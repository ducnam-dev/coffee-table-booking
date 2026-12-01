import copy
import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import uvicorn

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from database import db, DEFAULT_USERS, DEFAULT_MENU, DEFAULT_PROMOTIONS, VN_TZ
from booking_rules import (
    compute_table_day_view,
    expire_overdue_reservations,
    today_vn_ymd,
    validate_booking_datetime,
)
from fastapi import HTTPException
from main import app


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _seed_clean_data():
    now_dt = datetime.now(VN_TZ)
    return {
        "users": copy.deepcopy(DEFAULT_USERS),
        "tables": [
            {
                "id": 1,
                "name": "Bàn 01 (Cửa sổ)",
                "tableNumber": "B01",
                "seats": 2,
                "capacity": 2,
                "area": "BALCONY",
                "status": "AVAILABLE",
                "isNearWindow": True,
                "isWindowView": True,
                "hasSocket": True,
                "hasPowerOutlet": True,
            },
            {
                "id": 2,
                "name": "Bàn 02 (Trong nhà)",
                "tableNumber": "B02",
                "seats": 4,
                "capacity": 4,
                "area": "INDOOR",
                "status": "AVAILABLE",
                "isNearWindow": False,
                "isWindowView": False,
                "hasSocket": True,
                "hasPowerOutlet": True,
            },
            {
                "id": 3,
                "name": "Bàn 03 (Sân vườn VIP)",
                "tableNumber": "B03",
                "seats": 6,
                "capacity": 6,
                "area": "OUTDOOR",
                "status": "AVAILABLE",
                "isNearWindow": False,
                "isWindowView": False,
                "hasSocket": False,
                "hasPowerOutlet": False,
                "isOutdoor": True,
            },
            {
                "id": 4,
                "name": "Bàn 04 (Đang có khách)",
                "tableNumber": "B04",
                "seats": 4,
                "capacity": 4,
                "area": "INDOOR",
                "status": "OCCUPIED",
                "hasSocket": True,
                "hasPowerOutlet": True,
            },
        ],
        "menu": copy.deepcopy(DEFAULT_MENU)
        + [
            {
                "id": 99,
                "name": "Món Hết Hàng Test",
                "category": "Trà Sữa",
                "price": 30000,
                "description": "Đang tạm hết",
                "available": False,
            }
        ],
        "reservations": [
            {
                "id": 9001,
                "customerName": "Khách Đang Ngồi",
                "phone": "0901112223",
                "userId": 2,
                "tableId": 4,
                "tableNumber": "B04",
                "reservationDate": now_dt.strftime("%Y-%m-%d"),
                "reservationTime": "09:00",
                "guestCount": 2,
                "status": "COMPLETED",
                "orderItems": [],
                "totalAmount": 0,
                "depositAmount": 0,
                "createdAt": now_dt.isoformat(timespec="seconds"),
            }
        ],
        "user_tracking": [],
        "user_favorites": [],
        "promotions": copy.deepcopy(DEFAULT_PROMOTIONS),
    }


class AIBookingFlowTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmpdir = tempfile.TemporaryDirectory()
        cls.tmp_db_file = os.path.join(cls.tmpdir.name, "test_pam_data.json")
        db.data_file = cls.tmp_db_file
        with db.lock:
            db.data = _seed_clean_data()
            db.save()

        cls.port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{cls.port}/api"
        config = uvicorn.Config(app, host="127.0.0.1", port=cls.port, log_level="error")
        cls.server = uvicorn.Server(config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()

        deadline = time.time() + 10
        while not cls.server.started and time.time() < deadline:
            time.sleep(0.05)

    @classmethod
    def tearDownClass(cls):
        cls.server.should_exit = True
        cls.thread.join(timeout=5)
        cls.tmpdir.cleanup()

    def setUp(self):
        with db.lock:
            db.data = _seed_clean_data()
            db.save()
        self.tomorrow = (datetime.now().astimezone() + timedelta(days=1)).strftime("%Y-%m-%d")

    def _request(self, method: str, path: str, body=None, token: str = None):
        url = f"{self.base_url}{path}"
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8")
            return e.code, json.loads(raw) if raw else {}

    def _login(self, username: str, password: str):
        status, data = self._request("POST", "/auth/login", {"username": username, "password": password})
        self.assertEqual(status, 200, data)
        return data

    def test_happy_path_ai_recommend_and_booking_server_pricing(self):
        auth = self._login("customer", "customer")
        self.assertEqual(auth["phone"], "0988776655")
        token = auth["token"]

        # GET /auth/me reflects logged-in user
        st_me, me = self._request("GET", "/auth/me", token=token)
        self.assertEqual(st_me, 200)
        self.assertEqual(me["id"], 2)
        self.assertEqual(me["phone"], "0988776655")

        # AI recommend for 4 guests tomorrow at 19:00 -> NO order created & NO undersized B01 (2 seats)
        before_count = len(db.data["reservations"])
        st_ai, ai_data = self._request(
            "POST",
            "/ai/recommend",
            {
                "preference": "làm việc cần ổ cắm",
                "guestCount": 4,
                "reservationDate": self.tomorrow,
                "reservationTime": "19:00",
            },
        )
        self.assertEqual(st_ai, 200)
        self.assertEqual(len(db.data["reservations"]), before_count, "AI must never auto-create reservations")
        self.assertTrue(len(ai_data["recommendedDrinks"]) > 0)
        real_menu_ids = {m["id"] for m in db.data["menu"] if m.get("available")}
        for drink in ai_data["recommendedDrinks"]:
            self.assertIn(drink["id"], real_menu_ids)

        rec_ids = [t["id"] for t in ai_data["recommendedTables"]]
        self.assertNotIn(1, rec_ids, "B01 has 2 seats so must not be suggested for 4 guests")
        self.assertIn(2, rec_ids, "B02 has 4 seats and socket so should be suggested")
        for t in ai_data["recommendedTables"]:
            self.assertTrue(t["suggestReason"])
            self.assertGreaterEqual(t["capacity"], 4)

        # Confirm booking with tampered client prices / userId / status / deposit -> backend enforces real values
        # Trà Sữa Gạo Rang (id=1, 18k) x 2 + Ca Cao (id=6, 20k, Size L +8k + Kem muối +10k = 38k) x 1 => 36k + 38k = 74k
        # PAMWELCOME: 20% of 74000 = 14800 -> totalAmount = 59200
        st_res, created = self._request(
            "POST",
            "/reservations",
            {
                "userId": 999,
                "customerName": "Hacker",
                "phone": "0999999999",
                "status": "CONFIRMED",
                "depositAmount": 99999,
                "totalAmount": 1,
                "discountAmount": 70000,
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "19:00",
                "guestCount": 4,
                "promoCode": "PAMWELCOME",
                "idempotencyKey": "happy-key-1",
                "orderItems": [
                    {"menuItemId": 1, "name": "Fake", "price": 1, "quantity": 2},
                    {
                        "menuItemId": 6,
                        "price": 100,
                        "quantity": 1,
                        "size": "L",
                        "toppings": ["Kem muối thêm"],
                    },
                ],
            },
            token=token,
        )
        self.assertEqual(st_res, 200, created)
        self.assertEqual(created["userId"], 2)
        self.assertEqual(created["customerName"], "Nguyễn Khách Hàng")
        self.assertEqual(created["phone"], "0988776655")
        self.assertEqual(created["status"], "PENDING")
        self.assertEqual(created["depositAmount"], 0)
        self.assertEqual(created["holdMinutes"], 15)
        self.assertEqual(created["promoCode"], "PAMWELCOME")
        self.assertEqual(created["discountAmount"], 14800)
        self.assertEqual(created["totalAmount"], 59200)
        self.assertEqual(created["orderItems"][0]["price"], 18000)
        self.assertEqual(created["orderItems"][1]["price"], 38000)

    def test_auth_security_and_missing_phone_flow(self):
        # Unauthenticated rejected
        st_no_auth, _ = self._request(
            "POST",
            "/reservations",
            {"tableId": 2, "reservationDate": self.tomorrow, "reservationTime": "10:00", "guestCount": 2},
        )
        self.assertEqual(st_no_auth, 401)

        # Mock / forged unsigned token rejected
        st_mock, _ = self._request(
            "POST",
            "/reservations",
            {"tableId": 2, "reservationDate": self.tomorrow, "reservationTime": "10:00", "guestCount": 2},
            token="mock-jwt-token-pam-coffee",
        )
        self.assertEqual(st_mock, 401)
        st_forged, _ = self._request(
            "POST",
            "/reservations",
            {"tableId": 2, "reservationDate": self.tomorrow, "reservationTime": "10:00", "guestCount": 2},
            token="jwt-token-2-1700000000",
        )
        self.assertEqual(st_forged, 401)

        # Signup without phone -> fails reservation without phone -> invalid phone fails -> update /auth/me -> succeeds
        st_up, signup_data = self._request(
            "POST",
            "/auth/signup",
            {
                "username": "nophoneuser",
                "email": "nophone@test.com",
                "password": "secret",
                "fullName": "Chưa Có SĐT",
            },
        )
        self.assertEqual(st_up, 200, signup_data)
        new_token = signup_data["token"]
        self.assertEqual(signup_data["phone"], "")

        st_fail, _ = self._request(
            "POST",
            "/reservations",
            {"tableId": 2, "reservationDate": self.tomorrow, "reservationTime": "10:00", "guestCount": 2},
            token=new_token,
        )
        self.assertEqual(st_fail, 400)

        st_bad_phone, _ = self._request("PUT", "/auth/me", {"phone": "0123"}, token=new_token)
        self.assertEqual(st_bad_phone, 400)

        st_ok_phone, me_updated = self._request("PUT", "/auth/me", {"phone": "0912345678"}, token=new_token)
        self.assertEqual(st_ok_phone, 200)
        self.assertEqual(me_updated["phone"], "0912345678")

        st_book, res_created = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "10:00",
                "guestCount": 2,
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=new_token,
        )
        self.assertEqual(st_book, 200, res_created)
        self.assertEqual(res_created["phone"], "0912345678")

    def test_validation_errors_past_time_hours_capacity_menu_promo(self):
        token = self._login("customer", "customer")["token"]

        # Empty / missing orderItems must be rejected with 400 and keep table AVAILABLE
        st_empty_items, empty_data = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "10:00",
                "guestCount": 2,
                "orderItems": [],
            },
            token=token,
        )
        self.assertEqual(st_empty_items, 400)
        self.assertIn("ít nhất 1 món", empty_data.get("detail", "").lower())
        self.assertEqual(next(t for t in db.data["tables"] if t["id"] == 2)["status"], "AVAILABLE")

        # Past date
        st_past, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": "2020-01-01",
                "reservationTime": "10:00",
                "guestCount": 2,
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=token,
        )
        self.assertEqual(st_past, 400)

        # Past time today unit check
        fixed_now = datetime(2026, 12, 2, 14, 0).astimezone()
        with self.assertRaises(HTTPException) as ctx:
            validate_booking_datetime("2026-12-02", "13:55", now=fixed_now)
        self.assertEqual(ctx.exception.status_code, 400)

        # Outside opening hours (before 07:00 and after 22:00)
        st_early, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "06:30",
                "guestCount": 2,
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=token,
        )
        self.assertEqual(st_early, 400)
        st_late, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "22:30",
                "guestCount": 2,
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=token,
        )
        self.assertEqual(st_late, 400)

        # Guest count exceeds capacity (table 1 has 2 seats)
        st_cap, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 1,
                "reservationDate": self.tomorrow,
                "reservationTime": "10:00",
                "guestCount": 5,
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=token,
        )
        self.assertEqual(st_cap, 400)

        # Non-existent or unavailable menu item rejected
        st_fake_item, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "10:00",
                "guestCount": 2,
                "orderItems": [{"menuItemId": 99999, "quantity": 1}],
            },
            token=token,
        )
        self.assertEqual(st_fake_item, 400)

        st_oos, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "10:00",
                "guestCount": 2,
                "orderItems": [{"menuItemId": 99, "quantity": 1}],
            },
            token=token,
        )
        self.assertEqual(st_oos, 400)

        # Invalid promo rejected AND must not mutate table status
        st_promo, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "10:00",
                "guestCount": 2,
                "promoCode": "NOPE999",
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=token,
        )
        self.assertEqual(st_promo, 404)
        self.assertEqual(next(t for t in db.data["tables"] if t["id"] == 2)["status"], "AVAILABLE")

    def test_ai_never_fabricates_tables_when_no_table_fits_or_free(self):
        # 20 guests exceeds max table capacity (6) -> AI must return empty table lists & recommendedTable=None
        st_ai, data = self._request(
            "POST",
            "/ai/recommend",
            {
                "preference": "học nhóm",
                "guestCount": 20,
                "reservationDate": self.tomorrow,
                "reservationTime": "19:00",
            },
        )
        self.assertEqual(st_ai, 200)
        self.assertIsNone(data["recommendedTable"])
        self.assertEqual(data["recommendedTables"], [])
        self.assertEqual(data["availableTables"], [])
        self.assertIn("không còn bàn trống", data["availabilityMessage"].lower())

    def test_idempotency_double_submit_creates_only_once(self):
        token = self._login("customer", "customer")["token"]
        payload = {
            "tableId": 2,
            "reservationDate": self.tomorrow,
            "reservationTime": "15:00",
            "guestCount": 3,
            "idempotencyKey": "idem-retry-123",
            "orderItems": [{"menuItemId": 1, "quantity": 2}],
        }
        before = len(db.data["reservations"])
        s1, r1 = self._request("POST", "/reservations", payload, token=token)
        s2, r2 = self._request("POST", "/reservations", payload, token=token)
        self.assertEqual(s1, 200, r1)
        self.assertEqual(s2, 200, r2)
        self.assertEqual(r1["id"], r2["id"])
        self.assertEqual(len(db.data["reservations"]), before + 1)

    def test_concurrent_same_table_booking_conflict_409_and_different_slot_ok(self):
        t1 = self._login("customer", "customer")["token"]
        t2 = self._login("manager", "manager")["token"]

        def book(tok, req_time, key):
            return self._request(
                "POST",
                "/reservations",
                {
                    "tableId": 3,
                    "reservationDate": self.tomorrow,
                    "reservationTime": req_time,
                    "guestCount": 4,
                    "idempotencyKey": key,
                    "orderItems": [{"menuItemId": 2, "quantity": 1}],
                },
                token=tok,
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(book, t1, "19:00", "race-1")
            f2 = pool.submit(book, t2, "19:30", "race-2")
            res1, res2 = f1.result(), f2.result()

        statuses = sorted([res1[0], res2[0]])
        self.assertEqual(statuses, [200, 409], f"Expected one 200 and one 409, got {res1}, {res2}")

        # Same overlapping slot (19:30 tomorrow) on table 3 must return 409 Conflict and exclude table 3
        st_busy, avail_busy = self._request(
            "GET", f"/tables/available?date={self.tomorrow}&time=19:15&guestCount=4"
        )
        self.assertEqual(st_busy, 200)
        self.assertNotIn(3, [t["id"] for t in avail_busy])

        st_ai, ai_after = self._request(
            "POST",
            "/ai/recommend",
            {
                "preference": "học bài",
                "guestCount": 4,
                "reservationDate": self.tomorrow,
                "reservationTime": "19:15",
            },
        )
        self.assertEqual(st_ai, 200)
        self.assertNotIn(3, [t["id"] for t in ai_after["availableTables"]])

        s_conflict, _ = book(t2, "19:30", "race-conflict-2")
        self.assertEqual(s_conflict, 409)

        # Non-overlapping slot tomorrow (10:00) on table 3 IS allowed (multi-booking per day)
        st_free, avail_free = self._request(
            "GET", f"/tables/available?date={self.tomorrow}&time=10:00&guestCount=4"
        )
        self.assertEqual(st_free, 200)
        self.assertIn(3, [t["id"] for t in avail_free])
        s_diff, _ = book(t2, "10:00", "slot-morning-ok")
        self.assertEqual(s_diff, 200)

        # Table 4 is OCCUPIED today -> MUST be blocked for today even if slot is later today (unless tomorrow)
        today_str = today_vn_ymd()
        st_today_avail, today_avail = self._request(
            "GET", f"/tables/available?date={today_str}&time=21:30&guestCount=2"
        )
        self.assertEqual(st_today_avail, 200)
        self.assertNotIn(4, [t["id"] for t in today_avail], "OCCUPIED table today must not be suggested")

        s_occ_today, _ = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 4,
                "reservationDate": today_str,
                "reservationTime": "21:30",
                "guestCount": 2,
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=t1,
        )
        self.assertEqual(s_occ_today, 409)

    def test_per_date_table_status_multibooking_noshow_and_past_history(self):
        t_cust = self._login("customer", "customer")["token"]
        t_mgr = self._login("manager", "manager")["token"]
        today_str = today_vn_ymd()
        day_after = (datetime.now(VN_TZ) + timedelta(days=2)).strftime("%Y-%m-%d")

        # Create 2 bookings on B02 for tomorrow (18:30 first, then 10:00)
        s_late, r_late = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "18:30",
                "guestCount": 4,
                "idempotencyKey": "day-multi-1830",
                "orderItems": [{"menuItemId": 1, "quantity": 1}],
            },
            token=t_cust,
        )
        s_early, r_early = self._request(
            "POST",
            "/reservations",
            {
                "tableId": 2,
                "reservationDate": self.tomorrow,
                "reservationTime": "10:00",
                "guestCount": 2,
                "idempotencyKey": "day-multi-1000",
                "orderItems": [{"menuItemId": 2, "quantity": 1}],
            },
            token=t_cust,
        )
        self.assertEqual(s_late, 200, r_late)
        self.assertEqual(s_early, 200, r_early)

        # Future bookings MUST NOT overwrite today's table status!
        st_today, tables_today = self._request("GET", f"/tables?date={today_str}")
        self.assertEqual(st_today, 200)
        b02_today = next(t for t in tables_today if t["id"] == 2)
        b04_today = next(t for t in tables_today if t["id"] == 4)
        self.assertEqual(b02_today["status"], "AVAILABLE")
        self.assertEqual(b02_today["dayBookings"], [])
        self.assertEqual(b04_today["status"], "OCCUPIED")

        # Tomorrow view: ONLY RESERVED or AVAILABLE (never OCCUPIED), B02 lists 10:00 BEFORE 18:30
        st_tmrw, tables_tmrw = self._request("GET", f"/tables?date={self.tomorrow}")
        self.assertEqual(st_tmrw, 200)
        b02_tmrw = next(t for t in tables_tmrw if t["id"] == 2)
        b04_tmrw = next(t for t in tables_tmrw if t["id"] == 4)
        self.assertEqual(b04_tmrw["status"], "AVAILABLE", "Future dates must not show OCCUPIED from today")
        self.assertEqual(b02_tmrw["status"], "RESERVED")
        self.assertEqual([b["reservationTime"] for b in b02_tmrw["dayBookings"]], ["10:00", "18:30"])

        # Reservations tab sorted ascending by time on selected date
        st_res_day, res_day = self._request("GET", f"/reservations?date={self.tomorrow}", token=t_mgr)
        self.assertEqual(st_res_day, 200)
        self.assertEqual([r["reservationTime"] for r in res_day], ["10:00", "18:30"])

        # Empty day has empty reservations and all AVAILABLE
        st_other, res_other = self._request("GET", f"/reservations?date={day_after}", token=t_mgr)
        self.assertEqual(st_other, 200)
        self.assertEqual(res_other, [])

        # Per-booking action: marking 10:00 NO_SHOW keeps 18:30 RESERVED
        st_ns, r_ns = self._request(
            "PUT", f"/reservations/{r_early['id']}/status", {"status": "NO_SHOW"}, token=t_mgr
        )
        self.assertEqual(st_ns, 200, r_ns)
        self.assertEqual(r_ns["status"], "NO_SHOW")

        _, tables_after_ns = self._request("GET", f"/tables?date={self.tomorrow}")
        b02_after_ns = next(t for t in tables_after_ns if t["id"] == 2)
        self.assertEqual(b02_after_ns["status"], "RESERVED")
        self.assertEqual([b["id"] for b in b02_after_ns["dayBookings"]], [r_late["id"]])

        # Trying COMPLETED on future booking must fail 400
        st_fut_comp, _ = self._request(
            "PUT", f"/reservations/{r_late['id']}/status", {"status": "COMPLETED"}, token=t_mgr
        )
        self.assertEqual(st_fut_comp, 400)

        # Cancelling remaining 18:30 returns B02 tomorrow to AVAILABLE
        st_can, _ = self._request(
            "PUT", f"/reservations/{r_late['id']}/status", {"status": "CANCELLED"}, token=t_mgr
        )
        self.assertEqual(st_can, 200)
        _, tables_after_can = self._request("GET", f"/tables?date={self.tomorrow}")
        b02_after_can = next(t for t in tables_after_can if t["id"] == 2)
        self.assertEqual(b02_after_can["status"], "AVAILABLE")
        self.assertEqual(b02_after_can["dayBookings"], [])

        # Past history: read works without OCCUPIED, status mutation returns 400
        past_date = "2026-11-20"
        with db.lock:
            db.data["reservations"].append(
                {
                    "id": 7777,
                    "customerName": "Khách Lịch Sử",
                    "phone": "0901112223",
                    "userId": 2,
                    "tableId": 1,
                    "tableNumber": "B01",
                    "reservationDate": past_date,
                    "reservationTime": "09:30",
                    "guestCount": 2,
                    "status": "CONFIRMED",
                    "orderItems": [],
                }
            )
            db.save()

        st_past, tables_past = self._request("GET", f"/tables?date={past_date}")
        self.assertEqual(st_past, 200)
        self.assertEqual(next(t for t in tables_past if t["id"] == 4)["status"], "AVAILABLE")
        # 2026-11-20 CONFIRMED is past 15-min grace so auto-cancelled -> excluded from active RESERVED holds
        self.assertEqual(next(t for t in tables_past if t["id"] == 1)["status"], "AVAILABLE")
        st_past_res, res_past = self._request("GET", f"/reservations?date={past_date}", token=t_mgr)
        self.assertEqual(st_past_res, 200)
        self.assertEqual([r["id"] for r in res_past], [7777])
        st_past_mut, _ = self._request(
            "PUT", "/reservations/7777/status", {"status": "CANCELLED"}, token=t_mgr
        )
        self.assertEqual(st_past_mut, 400)

        # Midnight UTC+7 check: 2026-12-01 17:05 UTC is ALREADY 2026-12-02 00:05 VN
        midnight_utc = datetime.fromisoformat("2026-12-01T17:05:00+00:00")
        self.assertEqual(today_vn_ymd(midnight_utc), "2026-12-02")
        view_mid = compute_table_day_view(db.data["tables"][0], "2026-12-02", [], now=midnight_utc)
        self.assertEqual(view_mid["date"], "2026-12-02")

    def test_auto_cancel_after_15_minutes_grace_period(self):
        now = datetime(2026, 12, 2, 15, 0, tzinfo=VN_TZ)
        with db.lock:
            db.data["tables"][0]["status"] = "RESERVED"  # B01 -> overdue 16 min -> must become AVAILABLE
            db.data["tables"][1]["status"] = "RESERVED"  # B02 -> overdue 10 min -> must stay RESERVED
            db.data["reservations"].extend(
                [
                    {
                        "id": 8001,
                        "tableId": 1,
                        "tableNumber": "B01",
                        "reservationDate": "2026-12-02",
                        "reservationTime": "14:44",
                        "guestCount": 2,
                        "status": "CONFIRMED",
                    },
                    {
                        "id": 8002,
                        "tableId": 2,
                        "tableNumber": "B02",
                        "reservationDate": "2026-12-02",
                        "reservationTime": "14:50",
                        "guestCount": 2,
                        "status": "PENDING",
                    },
                ]
            )
            db.save()

        cancelled_count = expire_overdue_reservations(now=now)
        self.assertEqual(cancelled_count, 1)

        r_over = next(r for r in db.data["reservations"] if r["id"] == 8001)
        r_grace = next(r for r in db.data["reservations"] if r["id"] == 8002)
        t1 = next(t for t in db.data["tables"] if t["id"] == 1)
        t2 = next(t for t in db.data["tables"] if t["id"] == 2)
        t4 = next(t for t in db.data["tables"] if t["id"] == 4)

        self.assertEqual(r_over["status"], "CANCELLED")
        self.assertIn("15 phút", r_over["cancelReason"])
        self.assertEqual(t1["status"], "AVAILABLE")
        self.assertEqual(r_grace["status"], "PENDING")
        self.assertEqual(t2["status"], "RESERVED")
        self.assertEqual(t4["status"], "OCCUPIED")

    def test_checkin_guards_confirmed_today_vn_and_double_click_prevention(self):
        t_mgr = self._login("manager", "manager")["token"]
        today_str = today_vn_ymd()
        # Use a future time today (23:55 VN) or seed directly so it won't auto-expire during the test
        with db.lock:
            db.data["tables"][0]["status"] = "RESERVED"
            db.data["tables"][1]["status"] = "RESERVED"
            db.data["reservations"].extend(
                [
                    {
                        "id": 9101,
                        "customerName": "Đơn Chờ Duyệt Hôm Nay",
                        "userId": 2,
                        "tableId": 1,
                        "tableNumber": "B01",
                        "reservationDate": today_str,
                        "reservationTime": "23:50",
                        "guestCount": 2,
                        "status": "PENDING",
                        "orderItems": [],
                    },
                    {
                        "id": 9102,
                        "customerName": "Đơn Đã Duyệt Ngày Mai",
                        "userId": 2,
                        "tableId": 2,
                        "tableNumber": "B02",
                        "reservationDate": self.tomorrow,
                        "reservationTime": "10:00",
                        "guestCount": 2,
                        "status": "CONFIRMED",
                        "orderItems": [],
                    },
                    {
                        "id": 9103,
                        "customerName": "Đơn Đã Hủy Hôm Nay",
                        "userId": 2,
                        "tableId": 1,
                        "tableNumber": "B01",
                        "reservationDate": today_str,
                        "reservationTime": "23:55",
                        "guestCount": 2,
                        "status": "CANCELLED",
                        "orderItems": [],
                    },
                    {
                        "id": 9104,
                        "customerName": "Đơn Đã Duyệt Hôm Nay",
                        "userId": 2,
                        "tableId": 1,
                        "tableNumber": "B01",
                        "reservationDate": today_str,
                        "reservationTime": "23:45",
                        "guestCount": 2,
                        "status": "CONFIRMED",
                        "orderItems": [],
                    },
                ]
            )
            db.save()

        # 1. PENDING today -> COMPLETED must be rejected (must be CONFIRMED first)
        st_pending, _ = self._request(
            "PUT", "/reservations/9101/status", {"status": "COMPLETED"}, token=t_mgr
        )
        self.assertEqual(st_pending, 400)

        # 2. Future CONFIRMED -> COMPLETED rejected even if client tries spoofing reservationDate=today
        st_spoof, _ = self._request(
            "PUT",
            "/reservations/9102/status",
            {"status": "COMPLETED", "reservationDate": today_str, "date": today_str},
            token=t_mgr,
        )
        self.assertEqual(st_spoof, 400)

        # 3. CANCELLED today -> COMPLETED rejected
        st_cancelled, _ = self._request(
            "PUT", "/reservations/9103/status", {"status": "COMPLETED"}, token=t_mgr
        )
        self.assertEqual(st_cancelled, 400)

        # 4. Concurrent double check-in on CONFIRMED today -> strictly 1 succeeds (200), 1 rejected (409)
        results = []
        barrier = threading.Barrier(2)

        def checkin():
            barrier.wait()
            results.append(
                self._request("PUT", "/reservations/9104/status", {"status": "COMPLETED"}, token=t_mgr)
            )

        threads = [threading.Thread(target=checkin), threading.Thread(target=checkin)]
        for th in threads:
            th.start()
        for th in threads:
            th.join()

        codes = sorted(st for st, _ in results)
        self.assertEqual(codes, [200, 409], f"Expected [200, 409] on double check-in, got {results}")

        # Table B01 must now be OCCUPIED, reservation 9104 is COMPLETED
        b01 = next(t for t in db.data["tables"] if t["id"] == 1)
        r9104 = next(r for r in db.data["reservations"] if r["id"] == 9104)
        self.assertEqual(b01["status"], "OCCUPIED")
        self.assertEqual(r9104["status"], "COMPLETED")

        # Cannot cancel an already COMPLETED order
        st_cancel_done, _ = self._request(
            "PUT", "/reservations/9104/status", {"status": "CANCELLED"}, token=t_mgr
        )
        self.assertEqual(st_cancel_done, 400)


if __name__ == "__main__":
    unittest.main(verbosity=2)
