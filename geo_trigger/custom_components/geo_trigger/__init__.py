"""Read-only dashboard views for GeoTrigger."""

import asyncio

import aiohttp

from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP


def card_view(result, user):
    """Only show a derived value if every source is readable."""
    if result["widgetsAdminOnly"] and not user.is_admin:
        return {"accessDenied": True, "statuses": []}
    return {
        "version": "0.1.0",
        "connected": result["connected"],
        "statuses": [
            {key: status[key] for key in ("id", "name", "zone", "value")}
            for status in result["statuses"]
            if user.is_admin or all(
                user.permissions.check_entity(entity, POLICY_READ) for entity in status["entities"]
            )
        ],
    }


async def async_setup(hass, config):
    """Register a read-only command using the authenticated user."""
    connector = aiohttp.UnixConnector(path=hass.config.path(".geo_trigger", "cards.sock"))
    session = aiohttp.ClientSession(connector=connector, timeout=aiohttp.ClientTimeout(total=7))

    @websocket_api.websocket_command({"type": "geo_trigger/status"})
    @websocket_api.async_response
    async def status(_hass, connection, msg):
        try:
            async with session.get("http://localhost/view") as response:
                response.raise_for_status()
                result = await response.json()
            connection.send_result(msg["id"], card_view(result, connection.user))
        except (aiohttp.ClientError, OSError, asyncio.TimeoutError, ValueError, KeyError, TypeError):
            connection.send_error(msg["id"], "geo_trigger_unavailable", "GeoTrigger is unavailable.")

    async def close(_event):
        await session.close()

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, close)
    websocket_api.async_register_command(hass, status)
    return True
