"""نظام تسجيل حضور الطلاب - نسخة الويب (نفس منطق البرنامج الأصلي)"""
import json
import os
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import openpyxl

# ================= إعداد ملف الإكسل =================
base_path = os.path.dirname(os.path.abspath(__file__))
file_path = os.path.join(base_path, "students.xlsx")
page_path = os.path.join(base_path, "index.html")

LECTURES = 20
FIRST_COL = 4          # محاضرة 1
GRADE_COL = 24         # درجة الحضور
MARK = "✅"
lock = threading.Lock()


class AppError(Exception):
    pass


def open_book():
    # الملف يُقرأ في كل عملية، فأي تعديل يدوي عليه يظهر مباشرة
    if not os.path.exists(file_path):
        raise AppError("الملف students.xlsx غير موجود في نفس مجلد البرنامج.")
    try:
        wb = openpyxl.load_workbook(file_path)
    except Exception as e:
        raise AppError(f"حدث خطأ أثناء فتح ملف الإكسل: {e}")
    return wb, wb.active


def save_book(wb):
    # حفظ في ملف مؤقت ثم استبدال، حتى لا يتلف الملف لو انقطع الحفظ
    tmp = file_path + ".tmp.xlsx"
    try:
        wb.save(tmp)
        os.replace(tmp, file_path)
    except PermissionError:
        raise AppError("لم يتم الحفظ. اقفل ملف students.xlsx في الإكسل ثم حاول مرة أخرى.")
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def setup_columns():
    wb, sheet = open_book()
    titles = {FIRST_COL + i: f"محاضرة {i + 1}" for i in range(LECTURES)}
    titles[GRADE_COL] = "درجة الحضور"
    changed = False
    for col, title in titles.items():
        if sheet.cell(row=1, column=col).value != title:
            sheet.cell(row=1, column=col).value = title
            changed = True
    if changed:
        save_book(wb)


# ================= وظائف البرنامج =================
def as_text(value):
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def find_row(sheet, national_id):
    if not national_id:
        raise AppError("الرجاء إدخال الـ ID.")
    for row in range(2, sheet.max_row + 1):
        if as_text(sheet.cell(row=row, column=2).value) == national_id:
            return row
    raise AppError("الـ ID غير موجود في البيانات.")


def student_data(sheet, row, national_id):
    return {
        "name": str(sheet.cell(row=row, column=1).value or ""),
        "id": national_id,
        "attended": [sheet.cell(row=row, column=FIRST_COL + i).value == MARK for i in range(LECTURES)],
        "score": sheet.cell(row=row, column=GRADE_COL).value or 0,
    }


def mark_attendance(national_id, lecture):
    if not national_id:
        raise AppError("الرجاء إدخال الـ ID.")
    if not lecture:
        raise AppError("الرجاء اختيار رقم المحاضرة.")
    if not (lecture.isdecimal() and 1 <= int(lecture) <= LECTURES):
        raise AppError("رقم المحاضرة لازم يكون من 1 إلى 20.")
    wb, sheet = open_book()
    row = find_row(sheet, national_id)
    col = FIRST_COL - 1 + int(lecture)
    already = sheet.cell(row=row, column=col).value == MARK
    if not already:
        sheet.cell(row=row, column=col).value = MARK
        sheet.cell(row=row, column=GRADE_COL).value = sum(
            sheet.cell(row=row, column=FIRST_COL + i).value == MARK for i in range(LECTURES))
        save_book(wb)
    return {"already": already, "lecture": int(lecture), "student": student_data(sheet, row, national_id)}


def report(national_id):
    _, sheet = open_book()
    row = find_row(sheet, national_id)
    return {"student": student_data(sheet, row, national_id)}


ids_cache = (None, [])


def check_id(national_id):
    """هل الـ ID موجود؟ وهل فيه ID أطول بيبدأ بنفس الأرقام؟"""
    global ids_cache
    stamp = os.path.getmtime(file_path) if os.path.exists(file_path) else None
    if stamp is None or stamp != ids_cache[0]:
        _, sheet = open_book()
        ids_cache = (stamp, [as_text(r[0]) for r in sheet.iter_rows(
            min_row=2, min_col=2, max_col=2, values_only=True) if r[0] is not None])
    ids = ids_cache[1]
    return {"found": bool(national_id) and national_id in ids,
            "longer": any(i != national_id and i.startswith(national_id) for i in ids)}


# ================= السيرفر =================
class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, kind="application/json; charset=utf-8"):
        if isinstance(body, dict):
            body = json.dumps(body, ensure_ascii=False, default=str).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def local_only(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        if host in ("127.0.0.1", "localhost"):
            return True
        self.send(403, {"error": "غير مسموح."})
        return False

    def do_GET(self):
        if not self.local_only():
            return
        if self.path != "/":
            return self.send(404, {"error": "الصفحة غير موجودة."})
        with open(page_path, "rb") as f:
            self.send(200, f.read(), "text/html; charset=utf-8")

    def do_POST(self):
        if not self.local_only():
            return
        if not (self.headers.get("Content-Type") or "").startswith("application/json"):
            return self.send(415, {"error": "طلب غير صالح."})
        try:
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 < size <= 4096:
                raise AppError("طلب غير صالح.")
            data = json.loads(self.rfile.read(size))
            national_id = str(data.get("id", "")).strip()
            with lock:
                if self.path == "/api/check":
                    result = check_id(national_id)
                elif self.path == "/api/mark":
                    result = mark_attendance(national_id, str(data.get("lecture", "")).strip())
                elif self.path == "/api/report":
                    result = report(national_id)
                else:
                    return self.send(404, {"error": "الصفحة غير موجودة."})
            self.send(200, result)
        except AppError as e:
            self.send(400, {"error": str(e)})
        except Exception as e:
            self.send(500, {"error": f"حدث خطأ: {e}"})

    def log_message(self, *args):
        pass


def main():
    try:
        setup_columns()
    except AppError as e:
        print(e)
        input("اضغط Enter للإغلاق...")
        raise SystemExit(1)
    server = None
    for port in (8000, 8001, 8080, 0):
        try:
            if port and os.name == "nt":
                ThreadingHTTPServer.allow_reuse_address = False
            server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    url = f"http://127.0.0.1:{server.server_port}"
    print(f"Attendance system is running: {url}")
    print("Keep this window open. Close it to stop.")
    if not os.environ.get("NO_BROWSER"):
        threading.Timer(0.6, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
