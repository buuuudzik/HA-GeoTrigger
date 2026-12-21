"""Live GeoTrigger states from the local app's private Unix socket."""

import asyncio
import json
import logging

import aiohttp
from homeassistant.components.sensor import SensorEntity, SensorDeviceClass
from homeassistant.helpers import device_registry as dr, entity_registry as er

from . import DOMAIN

_LOGGER = logging.getLogger(__name__)
ICONS = {
    "speed": "mdi:speedometer",
    "motion": "mdi:map-marker-path",
    "driving": "mdi:car",
    "driving_last_5_min": "mdi:car-clock",
    "open_request": "mdi:gate-open",
    "close_request": "mdi:gate",
    "proximity_zone": "mdi:map-marker-radius",
    "proximity_trend": "mdi:map-marker-distance",
    "command": "mdi:gate-arrow-right",
}


class GeoEntity:
    _attr_should_poll = False
    _attr_has_entity_name = True
    _event_attributes = {"geo_trigger": True}

    @property
    def extra_state_attributes(self):
        return self._event_attributes

    _in_hass = False

    async def async_added_to_hass(self):
        self._in_hass = True

    async def async_will_remove_from_hass(self):
        self._in_hass = False

    def __init__(self, row, connected):
        self.entity_id = row["id"]
        self._attr_unique_id = self.entity_id.split(".", 1)[1]
        self._attr_icon = ICONS[row["kind"]]
        device = row["device"]
        self._attr_device_info = dr.DeviceInfo(
            identifiers={(DOMAIN, device)},
            name=row["name"],
            manufacturer="GeoTrigger",
            model=device.split("_", 1)[0].title(),
        )
        if row["kind"] == "speed":
            self._attr_device_class = SensorDeviceClass.SPEED
            self._attr_native_unit_of_measurement = "km/h"
        self.apply(row, connected)

    def apply(self, row, connected):
        name = row["kind"].replace("_", " ").capitalize()
        if row["place"]:
            name = f"{row['place']} · {name}"
        available = connected and row["value"] != "unavailable"
        attributes = {"geo_trigger": True}
        if row.get("auto_entry"):
            attributes["auto_entry"] = row["auto_entry"]
        if (self.name, getattr(self, "_value", None), self.available, self._event_attributes) == (
            name,
            row["value"],
            available,
            attributes,
        ):
            return
        self._event_attributes = attributes
        self._attr_name = name
        self._value = row["value"]
        self.set_value(self._value)
        self._attr_available = available
        if self._in_hass:
            self.async_write_ha_state()


class GeoSensor(GeoEntity, SensorEntity):
    def set_value(self, value):
        self._attr_native_value = None if value == "unavailable" else value


async def async_setup_entry(hass, entry, async_add_entities):
    entry.runtime_data["sensor"] = (GeoSensor, async_add_entities)


def start_stream(hass, entry):
    registry = er.async_get(hass)
    devices = dr.async_get(hass)
    live = {}

    def reconcile(view):
        rows = view["entities"]
        wanted = {row["id"] for row in rows}
        owners = {(DOMAIN, row["device"]) for row in rows}
        for item in er.async_entries_for_config_entry(registry, entry.entry_id):
            if item.platform == DOMAIN and f"{item.domain}.{item.unique_id}" not in wanted:
                registry.async_remove(item.entity_id)
        for device in dr.async_entries_for_config_entry(devices, entry.entry_id):
            if not owners.intersection(device.identifiers):
                devices.async_update_device(
                    device.id, remove_config_entry_id=entry.entry_id
                )
        for key in live.keys() - wanted:
            del live[key]
        new = {}
        # Clear the opposite request before publishing a new one.
        for row in sorted(rows, key=lambda r: r["value"] == "true"):
            key = row["id"]
            if key in live:
                live[key].apply(row, view["connected"])
                continue
            existing = hass.states.get(key)
            if (
                existing
                and existing.attributes.get("geo_trigger") is True
                and registry.async_get(key) is None
            ):
                hass.states.async_remove(key)
            domain = key.split(".", 1)[0]
            factory, add = entry.runtime_data[domain]
            live[key] = factory(row, view["connected"])
            new.setdefault(domain, []).append(live[key])
        for domain, entities in new.items():
            entry.runtime_data[domain][1](entities)

    async def listen():
        timeout = aiohttp.ClientTimeout(total=None, sock_connect=5, sock_read=45)
        path = hass.config.path(".geo_trigger", "cards.sock")
        while True:
            try:
                async with aiohttp.ClientSession(
                    connector=aiohttp.UnixConnector(path=path),
                    timeout=timeout,
                    read_bufsize=2**20,
                ) as client:
                    async with client.get("http://localhost/entities?motion=1") as response:
                        response.raise_for_status()
                        async for line in response.content:
                            if line.strip():
                                reconcile(json.loads(line))
            except (aiohttp.ClientError, OSError, asyncio.TimeoutError) as err:
                _LOGGER.debug("GeoTrigger disconnected: %s", err)
            except (KeyError, ValueError, TypeError):
                _LOGGER.exception("Invalid GeoTrigger snapshot")
            for sensor in live.values():
                if sensor.available and sensor._in_hass:
                    sensor._attr_available = False
                    sensor.async_write_ha_state()
            await asyncio.sleep(3)

    entry.async_create_background_task(hass, listen(), "GeoTrigger entity stream")
