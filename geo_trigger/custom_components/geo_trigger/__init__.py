"""GeoTrigger devices and read-only dashboard views."""

import asyncio

import aiohttp

from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP, Platform
from homeassistant.config_entries import SOURCE_IMPORT
from homeassistant.helpers import config_validation as cv

DOMAIN = "geo_trigger"
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


def card_view(result, user):
    """Only show a derived value if every source is readable."""
    if result["widgetsAdminOnly"] and not user.is_admin:
        return {"accessDenied": True, "statuses": []}
    return {
        "version": "0.8.9",
        "connected": result["connected"],
        "statuses": [
            {
                key: status[key]
                for key in (
                    "id", "name", "zone", "value", "device", "deviceId", "kind",
                    "meters", "progress", "trend", "navigation", "destinationName",
                    "carIcon", "occupied", "gear", "speed", "motion", "driving", "drivingLast5Min",
                )
                if key in status
            }
            for status in result["statuses"]
            if user.is_admin
            or all(
                user.permissions.check_entity(entity, POLICY_READ)
                for entity in status["entities"]
            )
        ],
    }


async def async_setup(hass, config):
    """Register a read-only command using the authenticated user."""
    connector = aiohttp.UnixConnector(
        path=hass.config.path(".geo_trigger", "cards.sock")
    )
    session = aiohttp.ClientSession(
        connector=connector, timeout=aiohttp.ClientTimeout(total=7)
    )

    @websocket_api.websocket_command({"type": "geo_trigger/status"})
    @websocket_api.async_response
    async def status(_hass, connection, msg):
        try:
            async with session.get("http://localhost/view") as response:
                response.raise_for_status()
                result = await response.json()
            connection.send_result(msg["id"], card_view(result, connection.user))
        except (
            aiohttp.ClientError,
            OSError,
            asyncio.TimeoutError,
            ValueError,
            KeyError,
            TypeError,
        ):
            connection.send_error(
                msg["id"], "geo_trigger_unavailable", "GeoTrigger is unavailable."
            )

    async def close(_event):
        await session.close()

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, close)
    websocket_api.async_register_command(hass, status)
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(
                DOMAIN, context={"source": SOURCE_IMPORT}, data={}
            )
        )
    return True


async def async_setup_entry(hass, entry):
    from .sensor import start_stream

    entry.runtime_data = {}
    await hass.config_entries.async_forward_entry_setups(entry, [Platform.SENSOR, Platform.BINARY_SENSOR])
    start_stream(hass, entry)
    return True


async def async_unload_entry(hass, entry):
    return await hass.config_entries.async_unload_platforms(entry, [Platform.SENSOR, Platform.BINARY_SENSOR])
