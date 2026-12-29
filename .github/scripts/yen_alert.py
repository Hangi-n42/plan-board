"""원/엔(100엔당 원)이 810원 아래나 830원 위로 넘어갈 때만 이슈에 댓글을 단다. 표준 라이브러리만 쓴다."""
import json
import os
import re
import urllib.request
from datetime import datetime, timedelta, timezone

LOW, HIGH, BACK = 810.0, 830.0, 1.0  # BACK: 경계에서 오락가락할 때 알림이 되풀이되지 않게 하는 여유
END = "2027-02-22"
TITLE = "원/엔 환율 알림"
MENTION = "@Kim-dingdong"
SOURCE = "https://api.coinbase.com/v2/exchange-rates?currency=JPY"


def zone(rate, before):
    if rate < LOW or (before == "low" and rate < LOW + BACK):
        return "low"
    if rate > HIGH or (before == "high" and rate > HIGH - BACK):
        return "high"
    return "mid"


def message(rate, now_zone, at):
    head = {"low": f"🎯 {LOW:.0f}원 아래로 왔어요. 1/3을 바꿀 때예요.",
            "high": f"⚠️ {HIGH:.0f}원을 넘었어요. 더 기다리지 말고 절반을 바꾸는 것을 권해요."}[now_zone]
    return (f"{MENTION} {head}\n\n100엔 = {rate:.1f}원 ({at} 한국 시간, Coinbase 시세. 은행에서 바꾸는 값과는 달라요)\n\n"
            f"<!-- zone:{now_zone} -->")


def call(url, body=None, token=None):
    headers = {"User-Agent": "yen-alert", "Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=30) as res:
        return json.load(res), res.headers


def main():
    now = datetime.now(timezone(timedelta(hours=9)))
    if f"{now:%Y-%m-%d}" > END:
        return
    res, headers = call(SOURCE)
    rate = float(res["data"]["rates"]["KRW"]) * 100
    print(f"::notice title=yen::{rate:.2f} cors={headers.get('access-control-allow-origin')}")
    if not 300 < rate < 2000:
        raise SystemExit(f"이상한 값: {rate}")

    api = f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}"
    token = os.environ["GITHUB_TOKEN"]
    issues, _ = call(f"{api}/issues?state=all&creator=app%2Fgithub-actions&per_page=100", token=token)
    issue = next((i for i in issues if i["title"] == TITLE), None)
    before = "mid"
    if issue:
        # 마지막으로 알린 구간은 댓글에, 그 뒤 가운데로 돌아왔는지는 본문에 적어 둔다.
        found = re.search(r"<!-- zone:(\w+) -->", issue["body"] or "")
        before = found.group(1) if found else "mid"
    now_zone = zone(rate, before)
    if now_zone == before:
        return
    body = f"810원 아래나 830원 위로 넘어갈 때 댓글로 알려요. {END}까지.\n\n<!-- zone:{now_zone} -->"
    if issue:
        number = issue["number"]
        patch = urllib.request.Request(f"{api}/issues/{number}", json.dumps({"body": body}).encode(),
                                       {"Authorization": f"Bearer {token}", "User-Agent": "yen-alert"}, method="PATCH")
    else:
        number = call(f"{api}/issues", {"title": TITLE, "body": body}, token)[0]["number"]
        patch = None
    if now_zone != "mid":
        call(f"{api}/issues/{number}/comments", {"body": message(rate, now_zone, f"{now:%m/%d %H:%M}")}, token)
    if patch:
        urllib.request.urlopen(patch, timeout=30).close()


if __name__ == "__main__":
    main()
