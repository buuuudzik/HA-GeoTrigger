"""Driving indicators for GeoTrigger devices."""

from homeassistant.components.binary_sensor import BinarySensorEntity

from .sensor import GeoEntity


class GeoDriving(GeoEntity, BinarySensorEntity):
    def set_value(self, value):
        self._attr_is_on = None if value == "unavailable" else value == "on"


async def async_setup_entry(hass, entry, async_add_entities):
    entry.runtime_data["binary_sensor"] = (GeoDriving, async_add_entities)
