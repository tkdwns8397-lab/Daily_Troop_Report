"""Activate the existing DailyTroopReport Firebase project from Google Cloud Shell."""
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

PROJECT = "dailytroopreport"
BASE = "projects/" + PROJECT
RULES = "https://firebaserules.googleapis.com/v1/"
AUTH = "https://identitytoolkit.googleapis.com/v1/" + BASE + "/accounts"
DB = "https://firestore.googleapis.com/v1/" + BASE + "/databases/(default)"
ROLES = {"hq": "본부", "p1": "1소대", "p2": "2소대", "mortar": "박격포반", "company": "중대"}
ALIASES = {"hq": "hq", "p1": "1p", "p2": "2p", "mortar": "mortar", "company": "company"}
ADDRESSES = json.loads((Path(__file__).parent.parent / "src" / "login-ids.json").read_text())
TOKEN = None
PRIVATE = Path.home() / ".config" / PROJECT / "accounts.json"


def api(method, url, data=None, missing=False):
    req = Request(url, method=method, headers={
        "Authorization": "Bearer " + TOKEN, "Content-Type": "application/json",
        "X-Goog-User-Project": PROJECT,
    }, data=json.dumps(data).encode() if data is not None else None)
    try:
        with urlopen(req, timeout=35) as response:
            return json.load(response)
    except HTTPError as error:
        if missing and error.code == 404:
            return None
        info = json.load(error).get("error", {})
        raise RuntimeError(str(error.code) + " · " + info.get("message", error.reason)) from None


def publish_rules():
    name = BASE + "/releases/cloud.firestore"
    current = api("GET", RULES + name, missing=True)
    source = (Path(__file__).parent.parent / "firestore.rules").read_text()
    if current:
        files = api("GET", RULES + current["rulesetName"])["source"]["files"]
        if len(files) == 1 and files[0]["content"].strip() == source.strip():
            return
        old = re.sub(r"//[^\n]*|/\*.*?\*/", "", files[0]["content"], flags=re.S)
        flat = re.sub(r"\s+", "", old)
        default = (r"(?:rules_version='2';)?servicecloud\.firestore\{match/databases/\{database\}/documents"
                   r"\{match/\{document=\*\*\}\{allowread,write:if(?:false|request\.time<timestamp\.date\(\d+,\d+,\d+\));\}\}\}")
        if len(files) != 1 or not re.fullmatch(default, flat):
            raise RuntimeError("기존 사용자 정의 규칙을 발견했습니다. 기존 앱의 접근 규칙을 보존하면서 firestore.rules를 병합한 후 콘솔에서 게시하세요. 계정만 설정할 때는 --members-only를 사용하세요.")
    created = api("POST", RULES + BASE + "/rulesets", {"source": {"files": [{"name": "firestore.rules", "content": source}]}})
    release = {"name": name, "rulesetName": created["name"]}
    if current:
        api("PATCH", RULES + name, {"release": release, "updateMask": "rulesetName"})
    else:
        api("POST", RULES + BASE + "/releases", release)
    if api("GET", RULES + name)["rulesetName"] != created["name"]:
        raise RuntimeError("배포한 Firestore 규칙 버전을 확인할 수 없습니다.")


def credentials():
    PRIVATE.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not PRIVATE.exists():
        existing = api("POST", AUTH + ":lookup", {"email": list(ADDRESSES.values())}).get("users", [])
        if existing:
            raise RuntimeError("담당 계정이 이미 등록되어 있습니다. 기존 로그인 정보를 사용하세요. 계정 배정은 Firebase 관리자 콘솔에서 확인하세요.")
        rows = {key: {"uid": "dtr-" + secrets.token_hex(16),
                      "alias": ALIASES[key], "email": ADDRESSES[ALIASES[key]],
                      "password": "Dt7!" + secrets.token_urlsafe(20)} for key in ROLES}
        # Save before sending any request so a retry reuses the same accounts.
        with os.fdopen(os.open(PRIVATE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
            json.dump(rows, f, ensure_ascii=False, indent=2)
    return json.loads(PRIVATE.read_text())


def activate():
    global TOKEN
    if sys.argv[1:] not in ([], ["--members-only"]):
        raise ValueError("python3 tools/activate.py [--members-only]")
    TOKEN = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    api("GET", DB)
    if not sys.argv[1:]:
        publish_rules()
    # Preserve existing domains and login providers.
    cfg_url = "https://identitytoolkit.googleapis.com/admin/v2/" + BASE + "/config"
    cfg = api("GET", cfg_url)
    email = cfg.get("signIn", {}).get("email", {})
    if not email.get("enabled") or not email.get("passwordRequired"):
        api("PATCH", cfg_url + "?updateMask=signIn.email.enabled,signIn.email.passwordRequired",
            {"signIn": {"email": {"enabled": True, "passwordRequired": True}}})
    rows = credentials()
    for key, label in ROLES.items():
        row = rows[key]
        found = api("POST", AUTH + ":lookup", {"localId": [row["uid"]]}).get("users", [])
        if not found:
            api("POST", AUTH, {"localId": row["uid"], "email": row["email"], "password": row["password"]})
        elif found[0].get("email") != row["email"]:
            raise RuntimeError(label + " 계정 식별자가 일치하지 않습니다.")
        fields = {"role": {"stringValue": "company" if key == "company" else "unit"}}
        if key != "company":
            fields["unit"] = {"stringValue": key}
        url = DB + "/documents/dtrMembers/" + row["uid"]
        old = api("GET", url, missing=True)
        if old is None:
            api("PATCH", url + "?currentDocument.exists=false", {"fields": fields})
        elif old.get("fields") != fields:
            raise RuntimeError(label + " 계정에 다른 권한이 이미 설정되어 있습니다.")
        print(label + " 계정 및 권한 확인")
    print("담당자별 이메일과 초기 비밀번호는 관리자 전용 파일에 있습니다.")
    print("cat " + str(PRIVATE))


if __name__ == "__main__":
    try:
        activate()
    except (RuntimeError, OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
