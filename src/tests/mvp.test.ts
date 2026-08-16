import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";

const app = createApp();
const server = app.listen(0);
await new Promise<void>((resolve) => {
  if (server.listening) resolve();
  else server.once("listening", () => resolve());
});
const address = server.address();
const port = typeof address === "object" && address ? address.port : 0;
const base = `http://127.0.0.1:${port}/api/v1`;
const stamp = Date.now();
const ownerEmail = `owner.${stamp}@test.queueless.dev`;
const staffEmail = `staff.${stamp}@test.queueless.dev`;
const password = "Password123!";
let accessToken = "";
let ownerId = "";
let queueId = "";
let queueSlug = "";
let businessId = "";

async function api(path: string, options: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(20_000),
  });
  const data = res.status === 204 ? null : await res.json();
  return { status: res.status, data };
}

before(async () => {
  const signup = await api("/auth/signup", {
    method: "POST",
    body: {
      name: "Test Owner",
      phone: "+910000000001",
      businessName: `Test Biz ${stamp}`,
      businessType: "Other",
      email: ownerEmail,
      password,
    },
  });
  assert.equal(signup.status, 201);
  accessToken = signup.data.tokens.accessToken;
  ownerId = signup.data.user.id;
  businessId = signup.data.business.id;
  await prisma.business.update({ where: { id: businessId }, data: { plan: "Growth" } });
});

after(async () => {
  if (businessId) {
    await prisma.business.deleteMany({ where: { id: businessId } });
  }
  server.close();
  await prisma.$disconnect();
});

test("signup and login", async () => {
  const login = await api("/auth/login", { method: "POST", body: { email: ownerEmail, password } });
  assert.equal(login.status, 200);
  assert.ok(login.data.tokens.accessToken);
});

test("join plus capacity full", async () => {
  const created = await api("/queues", {
    method: "POST",
    token: accessToken,
    body: {
      name: `Capacity ${stamp}`,
      avgServiceMinutes: 5,
      capacity: 1,
      tokenPrefix: "T",
    },
  });
  assert.equal(created.status, 201);
  queueId = created.data.id;
  queueSlug = created.data.slug;

  const first = await api(`/public/queues/${queueSlug}/join`, {
    method: "POST",
    body: { name: "First Guest", phone: "+910000000002" },
  });
  assert.equal(first.status, 201);

  const second = await api(`/public/queues/${queueSlug}/join`, {
    method: "POST",
    body: { name: "Second Guest", phone: "+910000000003" },
  });
  assert.equal(second.status, 422);
  assert.equal(second.data.error.code, "QUEUE_CAPACITY_FULL");
});

test("call-next with nobody waiting", async () => {
  const empty = await api("/queues", {
    method: "POST",
    token: accessToken,
    body: {
      name: `Empty ${stamp}`,
      avgServiceMinutes: 5,
      capacity: 10,
      tokenPrefix: "E",
    },
  });
  assert.equal(empty.status, 201);
  const action = await api(`/queues/${empty.data.id}/tickets/actions`, {
    method: "POST",
    token: accessToken,
    body: { action: "call-next" },
  });
  assert.equal(action.status, 422);
  assert.equal(action.data.error.code, "NOBODY_WAITING");
});

test("cannot delete last owner", async () => {
  const invite = await api("/staff/invites", {
    method: "POST",
    token: accessToken,
    body: { name: "Manager", email: staffEmail, role: "Manager" },
  });
  assert.equal(invite.status, 201);
  const token = String(invite.data.acceptUrl).split("token=")[1];
  const accept = await api("/auth/accept-invite", {
    method: "POST",
    body: { inviteToken: token, password },
  });
  assert.equal(accept.status, 200);
  const asManager = await api(`/staff/${ownerId}`, {
    method: "DELETE",
    token: accept.data.tokens.accessToken,
  });
  assert.equal(asManager.status, 422);
  assert.equal(asManager.data.error.code, "LAST_OWNER");
});
