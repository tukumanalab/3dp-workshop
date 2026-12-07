import { beforeEach, describe, expect, it } from "vitest";
import { PATCH as mePatch } from "@/app/api/workshops/[slug]/me/route";
import { verifySecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/ratelimit";
import { participantCookie, seedWorkshop } from "./helpers";
import { ctx, jsonReq, wsUrl } from "./workshopReq";

beforeEach(() => resetRateLimits());

describe("participant sets their own PIN", () => {
  it("sets, changes (current PIN required) and clears the PIN", async () => {
    const { workshop, mkParticipant } = await seedWorkshop();
    const p = await mkParticipant("me");
    const cookie = await participantCookie(p.id, workshop.id);
    const slug = workshop.slug;
    const patch = (body: unknown) => mePatch(jsonReq(wsUrl(slug, "/me"), "PATCH", cookie, body), ctx({ slug }));
    const hash = async () => (await prisma.participant.findUnique({ where: { id: p.id } }))!.pinHash;

    expect((await patch({ pin: "12a4" })).status).toBe(400);
    const set = await patch({ pin: "1234" });
    expect(set.status).toBe(200);
    expect((await set.json()).hasPin).toBe(true);
    expect(verifySecret("1234", (await hash())!)).toBe(true);

    expect((await patch({ pin: "5678" })).status).toBe(401);
    expect((await patch({ pin: "5678", currentPin: "0000" })).status).toBe(401);
    expect((await patch({ pin: "5678", currentPin: "1234" })).status).toBe(200);
    expect(verifySecret("5678", (await hash())!)).toBe(true);

    expect((await patch({ clearPin: true })).status).toBe(401);
    const cleared = await patch({ clearPin: true, currentPin: "5678" });
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).hasPin).toBe(false);
    expect(await hash()).toBeNull();
  });

  it("requires a participant cookie for this workshop", async () => {
    const { workshop } = await seedWorkshop();
    const other = await seedWorkshop();
    const outsider = await other.mkParticipant("x");
    const slug = workshop.slug;
    expect((await mePatch(jsonReq(wsUrl(slug, "/me"), "PATCH", undefined, { pin: "1234" }), ctx({ slug }))).status).toBe(401);
    const wrong = await participantCookie(outsider.id, other.workshop.id);
    expect((await mePatch(jsonReq(wsUrl(slug, "/me"), "PATCH", wrong, { pin: "1234" }), ctx({ slug }))).status).toBe(401);
    expect((await mePatch(jsonReq(wsUrl("nope", "/me"), "PATCH", wrong, { pin: "1234" }), ctx({ slug: "nope" }))).status).toBe(404);
  });
});
