"""Exercise the permission boundary without a running Home Assistant."""
import ast
from pathlib import Path
from types import SimpleNamespace
import unittest

source = Path(__file__).parent / "custom_components/geo_trigger/__init__.py"
module = ast.parse(source.read_text())
module.body = [f for f in module.body if isinstance(f, ast.FunctionDef) and f.name == "card_view"]
exec(compile(module, str(source), "exec"), globals())


class Permissions(unittest.TestCase):
    def test_scoped_read(self):
        globals()["POLICY_READ"] = "read"
        user = SimpleNamespace(is_admin=False, permissions=SimpleNamespace(
            check_entity=lambda entity, policy: entity == "gps" and policy == "read"))
        row = dict(id="1", name="A", zone="B", value="inside", entities=["gps"])
        view = dict(connected=True, widgetsAdminOnly=False, statuses=[
            row, dict(row, id="2", entities=["gps", "private"])])
        self.assertEqual(card_view(view, user)["statuses"],
                         [dict(id="1", name="A", zone="B", value="inside")])
        view["widgetsAdminOnly"] = True
        self.assertTrue(card_view(view, user)["accessDenied"])
        user.is_admin = True
        self.assertEqual(len(card_view(view, user)["statuses"]), 2)

    def test_details_are_scoped_to_all_sources(self):
        globals()["POLICY_READ"] = "read"
        user = SimpleNamespace(is_admin=False, permissions=SimpleNamespace(
            check_entity=lambda entity, policy: entity != "private"))
        row = dict(id="1", deviceId="car_a", device="A", kind="car", zone="Dom",
                   value="near", meters=111, progress=0.4, trend="approaching",
                   speed=0, motion="stationary", driving=False, drivingLast5Min=True,
                   gear="D", carIcon="modelY2022", occupied=True, navigation="matched", destinationName="Dom")
        view = dict(connected=True, widgetsAdminOnly=False, statuses=[
            dict(row, entities=["gps", "gear"], pos=[1, 2], target=15, trail=[]),
            dict(row, id="2", entities=["gps", "private"])])
        self.assertEqual(card_view(view, user)["statuses"], [row])
        user.is_admin = True
        self.assertEqual(card_view(view, user)["statuses"], [row, dict(row, id="2")])
