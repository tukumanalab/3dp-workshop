import { beforeEach, describe, expect, it } from "vitest";
import { POST as join } from "@/app/api/workshops/[slug]/join/route";
import { resetRateLimits } from "@/lib/ratelimit";
import { prisma } from "@/lib/db";
import { nameKey } from "@/lib/participants";
import { seedWorkshop } from "./helpers";

const call = (slug: string, body: unknown) =>
  join(
    new Request(`http://localhost/3dp/api/workshops/${slug}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) },
  );

const count = (workshopId: number) => prisma.participant.count({ where: { workshopId } });

beforeEach(() => resetRateLimits());

describe("join by display name", () => {
  it("joins with code + display name and sets an httpOnly cookie", async () => {
    const { workshop } = await seedWorkshop();
    const res = await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "たろう" });
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.participant).toMatchObject({ displayName: "たろう", hasPin: false });
    expect(j.created).toBe(true);
    expect(res.headers.get("set-cookie")).toContain(`lw_p_${workshop.id}=`);
    expect(res.headers.get("set-cookie")?.toLowerCase()).toContain("httponly");
  });

  it("the same name logs in as the same participant (ignoring width, case and spaces)", async () => {
    const { workshop } = await seedWorkshop();
    await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "Taro  Yamada" });
    const again = await call(workshop.slug, { joinCode: workshop.joinCode, displayName: " ｔａｒｏ yamada " });
    expect(again.status).toBe(200);
    const j = await again.json();
    expect(j.created).toBe(false);
    expect(j.participant.displayName).toBe("Taro Yamada");
    expect(await count(workshop.id)).toBe(1);
    expect(nameKey("Ｔａｒｏ　Yamada")).toBe("taro yamada");
  });

  it("rejects a wrong join code for new and PIN-less existing names", async () => {
    const { workshop, mkParticipant } = await seedWorkshop();
    await mkParticipant("はなこ");
    expect((await call(workshop.slug, { joinCode: "NOPE", displayName: "x" })).status).toBe(403);
    expect((await call(workshop.slug, { displayName: "はなこ" })).status).toBe(403);
    expect((await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "はなこ" })).status).toBe(200);
  });

  it("a name with a PIN requires the PIN but not the join code", async () => {
    const { workshop, mkParticipant } = await seedWorkshop();
    const p = await mkParticipant("じろう", "1234");
    const none = await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "じろう" });
    expect(none.status).toBe(401);
    expect((await none.json()).needPin).toBe(true);
    expect((await call(workshop.slug, { displayName: "じろう", pin: "0000" })).status).toBe(401);
    const ok = await call(workshop.slug, { displayName: "じろう", pin: "1234" });
    expect(ok.status).toBe(200);
    expect((await ok.json()).participant.hasPin).toBe(true);
    expect((await prisma.participant.findUnique({ where: { id: p.id } }))?.lastAccessAt).not.toBeNull();
  });

  it("a closed workshop refuses new names but lets existing ones back in", async () => {
    const { workshop, mkParticipant } = await seedWorkshop();
    await mkParticipant("いる");
    await prisma.workshop.update({ where: { id: workshop.id }, data: { isOpen: false } });
    expect((await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "新しい人" })).status).toBe(403);
    expect((await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "いる" })).status).toBe(200);
  });

  it("a deleted participant's name starts a new participant", async () => {
    const { workshop, mkParticipant } = await seedWorkshop();
    const old = await mkParticipant("さぶろう", "1234");
    await prisma.participant.update({ where: { id: old.id }, data: { deletedAt: new Date() } });
    const res = await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "さぶろう" });
    expect(res.status).toBe(200);
    expect((await res.json()).created).toBe(true);
  });

  it("legacy duplicate names are refused with 409", async () => {
    const { workshop, mkParticipant } = await seedWorkshop();
    await mkParticipant("dup");
    await mkParticipant("DUP");
    expect((await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "dup" })).status).toBe(409);
  });

  it("does not set a PIN on join and validates the name", async () => {
    const { workshop } = await seedWorkshop();
    const res = await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "しろう", pin: "1234" });
    expect((await res.json()).participant.hasPin).toBe(false);
    expect((await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "  " })).status).toBe(400);
    expect((await call(workshop.slug, { joinCode: workshop.joinCode, displayName: "x".repeat(41) })).status).toBe(400);
  });

  it("works without a join code when the workshop has none", async () => {
    const { workshop } = await seedWorkshop();
    await prisma.workshop.update({ where: { id: workshop.id }, data: { joinCode: null } });
    expect((await call(workshop.slug, { displayName: "ごろう" })).status).toBe(200);
  });

  it("rate limits repeated attempts", async () => {
    const { workshop, mkParticipant } = await seedWorkshop();
    await mkParticipant("guarded", "1234");
    let last = 0;
    for (let i = 0; i < 25; i += 1) last = (await call(workshop.slug, { displayName: "guarded", pin: "0000" })).status;
    expect(last).toBe(429);
  });
});
