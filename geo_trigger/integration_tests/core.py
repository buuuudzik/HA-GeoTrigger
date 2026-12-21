"""Run from geo_trigger with Home Assistant Core installed."""

import asyncio
from types import SimpleNamespace
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
import tempfile
from homeassistant import auth, bootstrap, config_entries, core, loader, setup
from homeassistant.helpers import device_registry as dr, entity_registry as er


async def run(home):
    node = await asyncio.create_subprocess_exec(
        "node",
        "integration_tests/bridge.mjs",
        home,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )
    assert await node.stdout.readline() == b"ready\n"
    hass = core.HomeAssistant(home)
    loader.async_setup(hass)
    hass.config.skip_pip = True
    config = {"geo_trigger": {}, "http": {"server_host": "127.0.0.1"}}
    hass.config_entries = config_entries.ConfigEntries(hass, config)
    await loader.async_get_custom_components(hass)
    await bootstrap.async_load_base_functionality(hass)
    hass.auth = await auth.auth_manager_from_config(hass, [], [])
    request = "sensor.car_tesla_place_dom_open_request"
    hass.states.async_set(request, "false", {"geo_trigger": True})

    async def wait_for(fn):
        async with asyncio.timeout(6):
            while not fn():
                await asyncio.sleep(0.05)

    try:
        assert await setup.async_setup_component(hass, "geo_trigger", config)
        await hass.async_block_till_done()
        (entry,) = hass.config_entries.async_entries("geo_trigger")
        print(entry.state)
        registry = er.async_get(hass)
        devices = dr.async_get(hass)
        sensors = lambda: er.async_entries_for_config_entry(registry, entry.entry_id)
        owners = lambda: dr.async_entries_for_config_entry(devices, entry.entry_id)
        await wait_for(lambda: len(sensors()) == 11)
        print([i.entity_id for i in sensors()])
        assert len(owners()) == 2 and all(
            i.device_id and i.unique_id for i in sensors()
        )
        assert registry.async_get(request).platform == "geo_trigger"
        handler, _ = hass.data["websocket_api"]["geo_trigger/status"]
        for name, groups, expected in [
            ("admin", [GROUP_ID_ADMIN], 1),
            ("user", [GROUP_ID_USER], 1),
            ("restricted", [], 0),
        ]:
            user = await hass.auth.async_create_user(name, group_ids=groups)
            assert user.is_admin == (name == "admin")
            result = asyncio.get_running_loop().create_future()
            connection = SimpleNamespace(
                user=user,
                send_result=lambda _, value: result.set_result(value),
                send_error=lambda *args: result.set_exception(RuntimeError(args)),
            )
            handler(hass, connection, {"id": 1, "type": "geo_trigger/status"})
            view = await asyncio.wait_for(result, 3)
            assert len(view["statuses"]) == expected and "entities" not in str(view)
        print("OK: admin, user and restricted dashboard reads")
        node.stdin.write(b"d\n")
        await wait_for(lambda: hass.states.get(request).state == "true")
        assert hass.states.get("sensor.place_dom_command").state == "open"
        assert hass.states.get(request).attributes["auto_entry"]["kind"] == "D"
        assert hass.states.get("sensor.place_dom_open_request").attributes["auto_entry"]["kind"] == "D"
        assert await hass.config_entries.async_reload(entry.entry_id)
        await wait_for(
            lambda: (
                hass.states.get(request) and hass.states.get(request).state == "true"
            )
        )
        assert len(sensors()) == 11
        node.stdin.write(b"add\n")
        await wait_for(lambda: len(sensors()) == 19 and len(owners()) == 3)
        assert registry.async_get(
            "sensor.tracker_gps_place_dom_proximity_zone"
        ).device_id
        node.stdin.write(b"move\n")
        for device in ("car_tesla", "tracker_gps"):
            await wait_for(lambda: hass.states.get(f"binary_sensor.{device}_driving").state == "on")
            assert hass.states.get(f"binary_sensor.{device}_driving_last_5_min").state == "on"
            assert hass.states.get(f"sensor.{device}_motion").state == "driving"
            assert float(hass.states.get(f"sensor.{device}_speed").state) > 6
        node.stdin.write(b"clear\n")
        await wait_for(lambda: not sensors() and not owners())
        print("OK: migration, devices, live requests, reload, removal")
    finally:
        node.stdin.close()
        await node.wait()
        await hass.async_stop(force=True)


with tempfile.TemporaryDirectory() as home:
    asyncio.run(run(home))
