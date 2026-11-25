"""Real people on NUMU: saved progress, the leaderboard, leagues and chat.

Tables and functions are in backend/supabase_community.sql. Everything goes
through this server (secret key), like the rest of the app.

Chat is kept simple for serverless hosting: while the Community page is open
the browser asks /api/community/poll every few seconds. Each poll returns the
open channel's latest messages (with edits, deletions and reactions) plus the
sidebar with unread counts, and marks the user as online.
"""

import random
import re
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException, Query
from postgrest.exceptions import APIError
from pydantic import BaseModel, Field

from api import supabase_api
from api.auth_routes import current_user


router = APIRouter(prefix="/api", tags=["Community"])

_MISSING = ("PGRST205", "PGRST202", "42P01", "42883")   # table / function not created yet
ONLINE_FOR = timedelta(minutes=2)
PAGE = 50
EMOJIS = ("👍", "❤️", "😂", "🔥", "🎉", "😮", "📈", "📉", "🤔", "👏")
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def db():
    return supabase_api.get_client()


def not_set_up(exc):
    if getattr(exc, "code", None) in _MISSING:
        return HTTPException(status_code=503, detail="Community features aren't set up on the server yet.")
    return exc


_NO_FUNCTION = ("PGRST202", "42883")


def missing_function(exc):
    """True when a fast-path SQL function hasn't been created yet (older schema)."""
    return getattr(exc, "code", None) in _NO_FUNCTION


def shape_messages(rows, user_id):
    out = []
    for m in rows or []:
        out.append({
            "id": m["id"],
            "author": {"id": m["user_id"], "name": m["author_name"], "level": m["author_level"]},
            "mine": m["user_id"] == user_id,
            "body": m["body"],
            "deleted": m["deleted"],
            "edited": m["edited"],
            "created_at": m["created_at"],
            "reply": m["reply"],
            "reactions": m["reactions"] or [],
        })
    return out


def now_iso():
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Who is calling (cached briefly so chat polling stays quick)
# ---------------------------------------------------------------------------

_user_cache = {}


def me(authorization):
    hit = _user_cache.get(authorization)
    if hit and hit[0] > time.time():
        return hit[1]
    user = current_user(authorization)
    if not user.get("name"):
        user["name"] = (user.get("email") or "Investor").split("@")[0][:40]
    if len(_user_cache) > 500:
        _user_cache.clear()
    _user_cache[authorization] = (time.time() + 60, user)
    return user


def touch(user, **extra):
    """Make sure the player has a row (so others can see their name) and mark them online."""
    row = {"user_id": user["id"], "name": user["name"][:40], "last_seen": now_iso(), **extra}
    db().table("player_stats").upsert(row, on_conflict="user_id").execute()


def is_online(last_seen):
    if not last_seen:
        return False
    try:
        seen = datetime.fromisoformat(str(last_seen).replace("Z", "+00:00"))
    except ValueError:
        return False
    return datetime.now(timezone.utc) - seen < ONLINE_FOR


# ---------------------------------------------------------------------------
# Progress (follows the player to any device) and the leaderboard
# ---------------------------------------------------------------------------

class Stats(BaseModel):
    xp: int = Field(ge=0, le=1_000_000)
    lessons: int = Field(ge=0, le=1000)
    streak: int = Field(ge=0, le=10_000)
    level: str = Field(default="", max_length=40)


class ProgressRequest(BaseModel):
    progress: dict
    stats: Stats


def clean_progress(progress):
    """Keep the saved progress a sane size and shape."""
    events = progress.get("events")
    if not isinstance(events, list):
        events = []
    good = []
    for e in events[-2000:]:
        if not isinstance(e, dict):
            continue
        at = e.get("at")
        points = e.get("points")
        if not isinstance(points, (int, float)) or not isinstance(at, str):
            continue
        try:
            datetime.fromisoformat(at.replace("Z", "+00:00"))
        except ValueError:
            continue
        good.append({**e, "points": max(0, min(1000, int(points)))})
    progress = {**progress, "events": good}
    if len(str(progress)) > 400_000:
        raise HTTPException(status_code=413, detail="Progress is too large to save.")
    return progress


@router.get("/me/progress")
def get_progress(authorization: str | None = Header(default=None)):
    user = me(authorization)
    try:
        rows = db().table("player_stats").select("progress, updated_at").eq("user_id", user["id"]).execute().data
    except APIError as exc:
        raise not_set_up(exc)
    if not rows or not rows[0].get("progress"):
        return {"progress": None, "updated_at": None}
    return {"progress": rows[0]["progress"], "updated_at": rows[0]["updated_at"]}


@router.put("/me/progress")
def save_progress(request: ProgressRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    progress = clean_progress(request.progress)
    try:
        touch(user, progress=progress, updated_at=now_iso(), **request.stats.model_dump())
    except APIError as exc:
        raise not_set_up(exc)
    return {"ok": True}


def board_row(row, user_id):
    return {
        "id": row["user_id"],
        "name": row["name"],
        "xp": row["xp"],
        "lessons": row["lessons"],
        "streak": row["streak"],
        "level": row["level"],
        "points": row["points"],
        "online": is_online(row["last_seen"]),
        "last_seen": row["last_seen"],
        "is_you": row["user_id"] == user_id,
    }


def my_leagues(user_id):
    try:
        rows = db().rpc("numu_my_leagues", {"p_user": user_id}).execute().data
        return [{**l, "owner": l["created_by"] == user_id} for l in rows]
    except APIError as exc:
        if not missing_function(exc):
            raise
    ids = [r["league_id"] for r in db().table("league_members").select("league_id").eq("user_id", user_id).execute().data]
    if not ids:
        return []
    leagues = db().table("leagues").select("id, name, code, created_by, created_at").in_("id", ids).order("created_at").execute().data
    counts = {}
    for r in db().table("league_members").select("league_id").in_("league_id", ids).execute().data:
        counts[r["league_id"]] = counts.get(r["league_id"], 0) + 1
    return [{**l, "members": counts.get(l["id"], 0), "owner": l["created_by"] == user_id} for l in leagues]


@router.get("/leaderboard")
def leaderboard(
    period: str = Query(default="week", pattern="^(week|season)$"),
    league: str | None = Query(default=None, max_length=64),
    authorization: str | None = Header(default=None),
):
    user = me(authorization)
    try:
        leagues = my_leagues(user["id"])
        if league and league not in {l["id"] for l in leagues}:  # only your own leagues
            league = None
        rows = db().rpc("numu_leaderboard", {"p_period": period, "p_league": league}).execute().data
    except APIError as exc:
        raise not_set_up(exc)
    ranked = [{**board_row(r, user["id"]), "rank": i + 1} for i, r in enumerate(rows)]
    return {"period": period, "league": league, "rows": ranked, "leagues": leagues}


class LeagueRequest(BaseModel):
    name: str = Field(min_length=2, max_length=32)


class JoinRequest(BaseModel):
    code: str = Field(min_length=6, max_length=6)


@router.post("/leagues")
def create_league(request: LeagueRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    name = re.sub(r"\s+", " ", request.name).strip()
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Give your league a name.")
    try:
        touch(user)
        for _ in range(5):
            code = "".join(random.choice(CODE_ALPHABET) for _ in range(6))
            try:
                league = db().table("leagues").insert({"name": name, "code": code, "created_by": user["id"]}).execute().data[0]
                break
            except APIError as exc:
                if exc.code != "23505":      # code already taken: try another
                    raise
        else:
            raise HTTPException(status_code=500, detail="Couldn't make an invite code. Try again.")
        db().table("league_members").insert({"league_id": league["id"], "user_id": user["id"]}).execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"league": {**league, "members": 1, "owner": True}}


@router.post("/leagues/join")
def join_league(request: JoinRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    code = request.code.strip().upper()
    try:
        touch(user)
        found = db().table("leagues").select("id, name, code").eq("code", code).execute().data
        if not found:
            raise HTTPException(status_code=404, detail="No league has that code. Check it and try again.")
        db().table("league_members").upsert({"league_id": found[0]["id"], "user_id": user["id"]}, on_conflict="league_id,user_id").execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"league": found[0]}


@router.delete("/leagues/{league_id}")
def leave_league(league_id: str, authorization: str | None = Header(default=None)):
    user = me(authorization)
    if not UUID_RE.match(league_id):
        raise HTTPException(status_code=404, detail="That league doesn't exist.")
    try:
        db().table("league_members").delete().eq("league_id", league_id).eq("user_id", user["id"]).execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"ok": True}


# ---------------------------------------------------------------------------
# Community chat
# ---------------------------------------------------------------------------

class ChannelRequest(BaseModel):
    name: str = Field(min_length=2, max_length=32)
    description: str = Field(default="", max_length=140)


class MessageRequest(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    reply_to: int | None = None


class EditRequest(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class ReactRequest(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class DmRequest(BaseModel):
    user_id: str = Field(min_length=36, max_length=36)


class ReadRequest(BaseModel):
    last_id: int = Field(ge=0)


def overview(user):
    rows = db().rpc("numu_community_overview", {"p_user": user["id"]}).execute().data
    people = db().table("player_stats").select("user_id, name, level, last_seen").order("last_seen", desc=True).limit(200).execute().data
    return shape_overview(rows, people, user)


def shape_overview(rows, people, user):
    channels, dms = [], []
    for r in rows:
        item = {
            "id": r["id"], "kind": r["kind"], "slug": r["slug"], "name": r["name"],
            "description": r["description"], "icon": r["icon"], "joined": r["joined"],
            "members": r["members"], "unread": r["unread"], "last_message_at": r["last_message_at"],
            "last_body": r["last_body"], "last_author": r["last_author"],
        }
        if r["kind"] == "dm":
            item.update({"other_id": r["other_user"], "name": r["other_name"] or "Someone", "online": is_online(r["other_seen"])})
            dms.append(item)
        else:
            channels.append(item)
    people = [
        {"id": p["user_id"], "name": p["name"], "level": p["level"], "online": is_online(p["last_seen"]),
         "last_seen": p["last_seen"], "is_you": p["user_id"] == user["id"]}
        for p in people
    ]
    return {
        "channels": channels,
        "dms": dms,
        "people": people,
        "unread": sum(c["unread"] for c in channels + dms),
        "emojis": EMOJIS,
    }


def channel_for(channel_id, user):
    """The channel, plus whether the user is in it. 404 for DMs they're not part of."""
    if not UUID_RE.match(channel_id or ""):
        raise HTTPException(status_code=404, detail="That channel doesn't exist.")
    rows = db().table("channels").select("id, kind, name, slug, description, icon, created_by").eq("id", channel_id).execute().data
    if not rows:
        raise HTTPException(status_code=404, detail="That channel doesn't exist anymore.")
    channel = rows[0]
    member = db().table("channel_members").select("last_read_id").eq("channel_id", channel_id).eq("user_id", user["id"]).execute().data
    if channel["kind"] == "dm" and not member:
        raise HTTPException(status_code=404, detail="That conversation doesn't exist.")
    channel["joined"] = bool(member)
    channel["last_read_id"] = member[0]["last_read_id"] if member else 0
    return channel


def load_messages(channel_id, user_id, before=None):
    q = db().table("messages").select("id, user_id, body, reply_to, created_at, edited_at, deleted_at").eq("channel_id", channel_id)
    if before:
        q = q.lt("id", before)
    rows = list(reversed(q.order("id", desc=True).limit(PAGE).execute().data))
    if not rows:
        return []
    ids = [r["id"] for r in rows]
    reply_ids = [r["reply_to"] for r in rows if r["reply_to"] and r["reply_to"] not in ids]
    replies = {}
    if reply_ids:
        for r in db().table("messages").select("id, user_id, body, deleted_at").in_("id", reply_ids).execute().data:
            replies[r["id"]] = r
    for r in rows:
        replies[r["id"]] = r
    authors = {r["user_id"] for r in rows if r["user_id"]} | {r["user_id"] for r in replies.values() if r["user_id"]}
    names = {}
    if authors:
        for p in db().table("player_stats").select("user_id, name, level").in_("user_id", list(authors)).execute().data:
            names[p["user_id"]] = p
    reactions = {}
    for x in db().table("message_reactions").select("message_id, user_id, emoji").in_("message_id", ids).execute().data:
        bucket = reactions.setdefault(x["message_id"], {})
        entry = bucket.setdefault(x["emoji"], {"emoji": x["emoji"], "count": 0, "mine": False, "names": []})
        entry["count"] += 1
        entry["mine"] = entry["mine"] or x["user_id"] == user_id
        if len(entry["names"]) < 8:
            entry["names"].append(names.get(x["user_id"], {}).get("name", "Someone"))

    def author(uid):
        p = names.get(uid) or {}
        return {"id": uid, "name": p.get("name") or "Former member", "level": p.get("level") or ""}

    out = []
    for r in rows:
        deleted = bool(r["deleted_at"])
        reply = None
        if r["reply_to"] and r["reply_to"] in replies:
            src = replies[r["reply_to"]]
            reply = {"id": src["id"], "author": author(src["user_id"])["name"],
                     "body": "" if src["deleted_at"] else src["body"][:140]}
        out.append({
            "id": r["id"],
            "author": author(r["user_id"]),
            "mine": r["user_id"] == user_id,
            "body": "" if deleted else r["body"],
            "deleted": deleted,
            "edited": bool(r["edited_at"]) and not deleted,
            "created_at": r["created_at"],
            "reply": reply,
            "reactions": [] if deleted else list(reactions.get(r["id"], {}).values()),
        })
    return out


@router.get("/community/poll")
def poll(
    channel: str | None = Query(default=None, max_length=64),
    authorization: str | None = Header(default=None),
):
    """Sidebar + the open channel's latest messages, in one request."""
    user = me(authorization)
    if channel and not UUID_RE.match(channel):
        channel = None
    try:
        res = db().rpc("numu_poll", {"p_user": user["id"], "p_name": user["name"], "p_channel": channel}).execute().data
        data = shape_overview(res["rows"], res["people"], user)
        if channel and res["channel"]:      # a channel that's gone: the page falls back to another one
            data["channel"] = res["channel"]
            data["messages"] = shape_messages(res["messages"], user["id"])
        return data
    except APIError as exc:
        if not missing_function(exc):
            raise not_set_up(exc)
    try:
        touch(user)
        data = overview(user)
        if channel:
            ch = channel_for(channel, user)
            data["channel"] = ch
            data["messages"] = load_messages(channel, user["id"])
    except APIError as exc:
        raise not_set_up(exc)
    return data


@router.get("/community/unread")
def unread(authorization: str | None = Header(default=None)):
    """Just the unread total, for the badge on the nav."""
    user = me(authorization)
    try:
        return {"unread": db().rpc("numu_unread", {"p_user": user["id"], "p_name": user["name"]}).execute().data or 0}
    except APIError as exc:
        if not missing_function(exc):
            raise not_set_up(exc)
    try:
        touch(user)
        rows = db().rpc("numu_community_overview", {"p_user": user["id"]}).execute().data
    except APIError as exc:
        raise not_set_up(exc)
    return {"unread": sum(r["unread"] for r in rows)}


@router.get("/presence")
def presence(authorization: str | None = Header(default=None)):
    """Mark this player online and say who else is on NUMU right now (seen in the last 2 minutes)."""
    user = me(authorization)
    since = (datetime.now(timezone.utc) - ONLINE_FOR).isoformat()
    try:
        touch(user)
        rows = (db().table("player_stats").select("user_id, name")
                .gte("last_seen", since).order("last_seen", desc=True).limit(50).execute().data)
        total = db().table("player_stats").select("user_id", count="exact").limit(1).execute().count or 0
    except APIError as exc:
        raise not_set_up(exc)
    return {
        "online": len(rows),
        "players": total,
        "names": [{"id": r["user_id"], "name": r["name"], "you": r["user_id"] == user["id"]} for r in rows[:12]],
    }


@router.get("/community/channels/{channel_id}/older")
def older(channel_id: str, before: int = Query(ge=1), authorization: str | None = Header(default=None)):
    user = me(authorization)
    try:
        channel_for(channel_id, user)
        try:
            rows = db().rpc("numu_messages", {"p_user": user["id"], "p_channel": channel_id, "p_before": before}).execute().data
            return {"messages": shape_messages(rows, user["id"])}
        except APIError as exc:
            if not missing_function(exc):
                raise
        return {"messages": load_messages(channel_id, user["id"], before=before)}
    except APIError as exc:
        raise not_set_up(exc)


@router.post("/community/channels")
def create_channel(request: ChannelRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    name = re.sub(r"[^a-z0-9-]+", "-", request.name.strip().lower()).strip("-")[:32]
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Use at least 2 letters or numbers for the name.")
    try:
        touch(user)
        if db().table("channels").select("id").eq("slug", name).execute().data:
            raise HTTPException(status_code=409, detail=f"#{name} already exists. Join it instead, or pick another name.")
        ch = db().table("channels").insert({
            "kind": "public", "slug": name, "name": name,
            "description": request.description.strip(), "icon": "hash", "created_by": user["id"],
        }).execute().data[0]
        db().table("channel_members").insert({"channel_id": ch["id"], "user_id": user["id"]}).execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"channel": ch}


@router.post("/community/channels/{channel_id}/join")
def join_channel(channel_id: str, authorization: str | None = Header(default=None)):
    user = me(authorization)
    try:
        ch = channel_for(channel_id, user)
        if ch["kind"] != "public":
            raise HTTPException(status_code=400, detail="You can't join that.")
        last = db().table("messages").select("id").eq("channel_id", channel_id).order("id", desc=True).limit(1).execute().data
        db().table("channel_members").upsert(
            {"channel_id": channel_id, "user_id": user["id"], "last_read_id": last[0]["id"] if last else 0},
            on_conflict="channel_id,user_id").execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"ok": True}


@router.post("/community/channels/{channel_id}/leave")
def leave_channel(channel_id: str, authorization: str | None = Header(default=None)):
    user = me(authorization)
    try:
        db().table("channel_members").delete().eq("channel_id", channel_id).eq("user_id", user["id"]).execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"ok": True}


@router.post("/community/channels/{channel_id}/messages")
def send_message(channel_id: str, request: MessageRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    body = request.body.strip()
    if not body:
        raise HTTPException(status_code=400, detail="Write something first.")
    if not UUID_RE.match(channel_id):
        raise HTTPException(status_code=404, detail="That channel doesn't exist.")
    try:
        new_id = db().rpc("numu_send", {"p_user": user["id"], "p_channel": channel_id, "p_body": body, "p_reply": request.reply_to}).execute().data
        return {"id": new_id}
    except APIError as exc:
        codes = {"NM404": 404, "NM403": 403, "NM429": 429}
        if exc.code in codes:
            raise HTTPException(status_code=codes[exc.code], detail=exc.message)
        if not missing_function(exc):
            raise not_set_up(exc)
    try:
        ch = channel_for(channel_id, user)
        if not ch["joined"]:
            if ch["kind"] != "public":
                raise HTTPException(status_code=403, detail="You're not in this conversation.")
            db().table("channel_members").upsert({"channel_id": channel_id, "user_id": user["id"]}, on_conflict="channel_id,user_id").execute()
        # A little spam guard: at most 8 messages in 10 seconds.
        since = (datetime.now(timezone.utc) - timedelta(seconds=10)).isoformat()
        recent = db().table("messages").select("id", count="exact").eq("user_id", user["id"]).gte("created_at", since).execute()
        if (recent.count or 0) >= 8:
            raise HTTPException(status_code=429, detail="Slow down a little, then try again.")
        reply_to = request.reply_to
        if reply_to and not db().table("messages").select("id").eq("id", reply_to).eq("channel_id", channel_id).execute().data:
            reply_to = None
        row = db().table("messages").insert({"channel_id": channel_id, "user_id": user["id"], "body": body, "reply_to": reply_to}).execute().data[0]
        db().table("channel_members").update({"last_read_id": row["id"]}).eq("channel_id", channel_id).eq("user_id", user["id"]).execute()
        touch(user)
    except APIError as exc:
        raise not_set_up(exc)
    return {"id": row["id"]}


@router.post("/community/channels/{channel_id}/read")
def mark_read(channel_id: str, request: ReadRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    try:
        (db().table("channel_members").update({"last_read_id": request.last_id})
            .eq("channel_id", channel_id).eq("user_id", user["id"]).lt("last_read_id", request.last_id).execute())
    except APIError as exc:
        raise not_set_up(exc)
    return {"ok": True}


def own_message(message_id, user):
    rows = db().table("messages").select("id, user_id, channel_id, deleted_at").eq("id", message_id).execute().data
    if not rows or rows[0]["deleted_at"]:
        raise HTTPException(status_code=404, detail="That message is gone.")
    if rows[0]["user_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="You can only change your own messages.")
    return rows[0]


@router.patch("/community/messages/{message_id}")
def edit_message(message_id: int, request: EditRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    body = request.body.strip()
    if not body:
        raise HTTPException(status_code=400, detail="Write something first.")
    try:
        own_message(message_id, user)
        db().table("messages").update({"body": body, "edited_at": now_iso()}).eq("id", message_id).execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"ok": True}


@router.delete("/community/messages/{message_id}")
def delete_message(message_id: int, authorization: str | None = Header(default=None)):
    user = me(authorization)
    try:
        own_message(message_id, user)
        db().table("messages").update({"deleted_at": now_iso()}).eq("id", message_id).execute()
        db().table("message_reactions").delete().eq("message_id", message_id).execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"ok": True}


@router.post("/community/messages/{message_id}/react")
def react(message_id: int, request: ReactRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    if request.emoji not in EMOJIS:
        raise HTTPException(status_code=400, detail="Pick one of the reactions.")
    try:
        rows = db().table("messages").select("channel_id, deleted_at").eq("id", message_id).execute().data
        if not rows or rows[0]["deleted_at"]:
            raise HTTPException(status_code=404, detail="That message is gone.")
        channel_for(rows[0]["channel_id"], user)
        mine = (db().table("message_reactions").select("emoji").eq("message_id", message_id)
                .eq("user_id", user["id"]).eq("emoji", request.emoji).execute().data)
        if mine:
            (db().table("message_reactions").delete().eq("message_id", message_id)
                .eq("user_id", user["id"]).eq("emoji", request.emoji).execute())
        else:
            db().table("message_reactions").insert({"message_id": message_id, "user_id": user["id"], "emoji": request.emoji}).execute()
    except APIError as exc:
        raise not_set_up(exc)
    return {"on": not mine}


@router.post("/community/dm")
def open_dm(request: DmRequest, authorization: str | None = Header(default=None)):
    user = me(authorization)
    if not UUID_RE.match(request.user_id):
        raise HTTPException(status_code=404, detail="That person isn't on NUMU.")
    try:
        touch(user)
        if not db().table("player_stats").select("user_id").eq("user_id", request.user_id).execute().data:
            raise HTTPException(status_code=404, detail="That person isn't on NUMU.")
        channel_id = db().rpc("numu_open_dm", {"p_user": user["id"], "p_other": request.user_id}).execute().data
    except APIError as exc:
        if exc.code == "P0001":
            raise HTTPException(status_code=400, detail=exc.message)
        raise not_set_up(exc)
    return {"channel_id": channel_id}
