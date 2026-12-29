import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const frontend = fileURLToPath(new URL("../../../frontend/", import.meta.url));
const secret = "isolated-study-group-test";
const dbName = "lab_ninja.sqlite3";
const path = "/dsa/study-groups";
const v2 = path + "/v2";
const jwt = (uid) => {
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload =
    encode({ alg: "HS256", typ: "JWT" }) +
    "." +
    encode({ sub: String(uid), sv: 0 });
  return (
    payload +
    "." +
    createHmac("sha256", secret).update(payload).digest("base64url")
  );
};

function seed(dir) {
  const db = new DatabaseSync(join(dir, dbName));
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,display_name TEXT,role TEXT,status TEXT,session_version INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO users(id,email,display_name,role,status) VALUES
      (1,'host@example.test','Host','user','approved'),(2,'learner@example.test','Learner','user','approved'),
      (3,'instructor@example.test','Instructor','instructor','approved'),(4,'outsider@example.test','Outsider','user','approved'),
      (5,'admin@example.test','Admin','admin','approved'),(6,'pending@example.test','Pending','user','pending');
    CREATE TABLE dsa_topics(id TEXT PRIMARY KEY,name TEXT NOT NULL,brief TEXT NOT NULL,category TEXT NOT NULL,
      difficulty TEXT NOT NULL,prerequisites_json TEXT DEFAULT '[]',subtopics_json TEXT DEFAULT '[]',is_custom INTEGER DEFAULT 0,owner_id INTEGER);
    INSERT INTO dsa_topics(id,name,brief,category,difficulty,owner_id) VALUES
      ('arrays','Arrays','Practice arrays','Arrays','Easy',NULL),('private','Private question','Shared on purpose','Custom','Medium',2),
      ('unshared','Private notes','Keep private','Custom','Medium',2);
    CREATE TABLE dsa_week_plan_profiles(user_id INTEGER, plan_json TEXT, is_active INTEGER);
    INSERT INTO dsa_week_plan_profiles VALUES(2,'{"assignments":{"arrays":1}}',1);
    CREATE TABLE lms_classes(id TEXT PRIMARY KEY,name TEXT,slug TEXT,owner_id INTEGER);
    CREATE TABLE lms_subjects(id TEXT PRIMARY KEY,class_id TEXT,name TEXT,slug TEXT,order_index INTEGER);
    CREATE TABLE lms_lessons(id TEXT PRIMARY KEY,class_id TEXT,subject_id TEXT,title TEXT,slug TEXT,order_index INTEGER);
    CREATE TABLE lms_class_members(class_id TEXT,user_id INTEGER,status TEXT,joined_at TEXT,PRIMARY KEY(class_id,user_id));
    CREATE TABLE lms_user_progress(id TEXT PRIMARY KEY,user_id INTEGER,lesson_id TEXT,completed INTEGER,last_viewed_at TEXT);
    INSERT INTO lms_classes VALUES('class-synthetic','Synthetic class','synthetic-class',3);
    INSERT INTO lms_class_members VALUES('class-synthetic',1,'enrolled',CURRENT_TIMESTAMP);
    INSERT INTO lms_subjects VALUES('unit','class-synthetic','Unit','unit',0);
    INSERT INTO lms_lessons VALUES('lesson','class-synthetic','unit','Synthetic lesson','lesson',0);
  `);
  db.close();
  writeFileSync(join(dir, "lab_ninja.version"), "synthetic-v1\n");
}

function silentWav() {
  const bytes = Buffer.alloc(44 + 8000);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}

async function checkMobileCall(page, a) {
  await page.context().grantPermissions(["microphone"], { origin: a });
  await page.route(/\/api\/voice\/stt(?:\?|$)/, async (route) => {
    assert.ok(
      route.request().postDataBuffer().length > 0,
      "microphone recording is sent for transcription",
    );
    await route.fulfill({ json: { text: "Check my tasks" } });
  });
  await page.route(/\/api\/voice\/tts(?:\?|$)/, (route) =>
    route.fulfill({ contentType: "audio/wav", body: silentWav() }),
  );
  await page.route(/\/todo\/agent\/chat$/, (route) =>
    route.fulfill({
      json: {
        reply: "Your test tasks are ready.",
        speech: "Your test tasks are ready.",
      },
    }),
  );

  await page.getByRole("button", { name: "Call Hammy" }).click();
  const dialog = page.getByRole("dialog", { name: "Hammy", exact: true });
  await dialog.waitFor();
  assert.equal(
    await page.locator('aside[aria-label="Menu"]').getAttribute("data-open"),
    "false",
    "the mobile launcher hands off to the call sheet",
  );
  const finish = dialog.getByRole("button", { name: "Finish speaking" });
  await finish.click({ trial: true });
  // Give the fake mic a short audio sample to encode before stopping.
  await page.waitForTimeout(350);
  const spokenReply = page.waitForResponse(/\/api\/voice\/tts(?:\?|$)/);
  await finish.click();
  assert.ok((await spokenReply).ok(), "the spoken reply is fetched");
  try {
    await dialog
      .getByText("Your test tasks are ready.", { exact: true })
      .waitFor();
  } catch (error) {
    throw new Error(`${error.message}\n${await dialog.innerText()}`);
  }
  try {
    await finish.waitFor();
  } catch (error) {
    throw new Error(`${error.message}\n${await dialog.innerText()}`);
  }
  await page.setViewportSize({ width: 760, height: 340 });
  await dialog.getByRole("button", { name: "End call" }).click();
  await dialog
    .getByRole("textbox", { name: "Message Hammy" })
    .fill("Follow up");
  await dialog
    .getByRole("button", { name: "Send message" })
    .click({ trial: true });
  await dialog.getByRole("button", { name: "Close Hammy" }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 390, height: 850 });
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) =>
    server.listen(0, "127.0.0.1", resolve).on("error", reject),
  );
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function start(t, root, dir, name) {
  const runtime = join(root, name);
  mkdirSync(runtime);
  const port = await freePort();
  const base = "http://127.0.0.1:" + port;
  const child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(port),
    ],
    {
      cwd: frontend,
      env: {
        ...process.env,
        TMPDIR: runtime,
        VERCEL: "1",
        LABNINJA_DB_DIR: dir,
        LABNINJA_SYNC_REMOTE_DIR: dir,
        LABNINJA_SYNC_TAG: name,
        LABNINJA_NEON_SYNC: "",
        LABNINJA_JWT_SECRET: secret,
        TURSO_DATABASE_URL: "",
        TURSO_AUTH_TOKEN: "",
        NEON_DATABASE_URL: "",
        DATABASE_URL: "",
        FIREBASE_SERVICE_ACCOUNT: "",
        FIREBASE_SERVICE_ACCOUNT_JSON: "",
        NEXT_TELEMETRY_DISABLED: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let log = "";
  child.stdout.on("data", (data) => {
    log = (log + data).slice(-8000);
  });
  child.stderr.on("data", (data) => {
    log = (log + data).slice(-8000);
  });
  t.after(() => child.kill());
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw new Error(log);
    try {
      if ((await fetch(base + "/study-groups")).ok) return base;
    } catch {
      /* startup */
    }
    await delay(250);
  }
  throw new Error("Server did not start\n" + log);
}

async function api(base, user, endpoint, fields, status = 200) {
  const response = await fetch(base + endpoint, {
    method: fields ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${jwt(user)}`,
      "Content-Type": "application/json",
    },
    body: fields ? JSON.stringify(fields) : undefined,
  });
  const body = await response.text();
  assert.equal(
    response.status,
    status,
    `${fields?.action ?? "GET"} ${endpoint}: ${body.slice(0, 500)}`,
  );
  return JSON.parse(body);
}

test(
  "migrates two existing groups and shares authorized progress and reminders across workers",
  { timeout: 120_000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), "labninja-study-groups-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const remote = join(root, "shared");
    mkdirSync(remote);
    seed(remote);
    const a = await start(t, root, remote, "worker-a");
    const b = await start(t, root, remote, "worker-b");

    const { id: groupId } = await api(a, 1, path, {
      action: "create",
      name: "Existing group",
    });
    const { id: otherId } = await api(a, 3, path, {
      action: "create",
      name: "Other existing group",
    });
    const legacy = (user, action, fields = {}) =>
      api(a, user, path, { action, groupId, ...fields });
    const details = (base, user, id = groupId) =>
      api(base, user, path + "?group=" + id);
    const action = (user, action, fields = {}, status = 200, base = a) =>
      api(base, user, v2, { groupId, action, ...fields }, status);
    const read = (base, user, fields = {}, status = 200) =>
      api(
        base,
        user,
        v2 + "?" + new URLSearchParams({ group: groupId, ...fields }),
        undefined,
        status,
      );
    await legacy(2, "join");
    await legacy(5, "approve", { userId: 2 });
    await legacy(2, "share", { topicId: "private" });
    await legacy(2, "complete", { topicId: "arrays", completed: true });
    const before = await details(a, 2);
    assert.deepEqual(before.myPlanIds, ["arrays"]);
    assert.deepEqual(
      before.questions.map((row) => row.id),
      ["arrays", "private"],
    );
    await read(a, 4, {}, 403);
    await read(a, 6, {}, 403);
    const migrated = await read(a, 1);
    const dsaId = migrated.subjects[0].id;
    assert.match(dsaId, /^dsa-/);
    assert.equal((await read(b, 1)).subjects[0].id, dsaId);
    assert.deepEqual(await details(b, 2), before);
    assert.equal((await details(b, 3, otherId)).group.id, otherId);
    assert.equal((await read(b, 3, { group: otherId })).subjects.length, 1);

    await action(2, "create-subject", { title: "Unauthorized" }, 403);
    const { subjectId } = await action(1, "create-subject", {
      title: "Architecture",
    });
    const { itemId } = await action(2, "add-item", {
      subjectId,
      kind: "topic",
      title: "Event queues",
    });
    const { itemId: assignedId } = await action(1, "add-item", {
      subjectId,
      kind: "assignment",
      title: "Compare alternatives",
      assignedTo: 2,
      dueOn: "2027-01-01",
    });
    await action(
      1,
      "complete",
      { subjectId, itemId: assignedId, completed: true },
      403,
    );
    await action(2, "complete", { subjectId, itemId, completed: true }, 200, b);
    await action(2, "comment", {
      subjectId,
      itemId,
      message: "What are the tradeoffs?",
    });
    let view = await read(b, 1, { subject: subjectId, item: itemId });
    assert.equal(view.discussion[0].body, "What are the tradeoffs?");
    assert.deepEqual(view.items.find((row) => row.id === itemId).doneBy, [2]);
    assert.deepEqual(
      view.members
        .find((row) => row.id === 1)
        .subjects.map((x) => [x.completed, x.total]),
      [
        [0, 2],
        [0, 1],
      ],
    );
    assert.deepEqual(
      view.members
        .find((row) => row.id === 2)
        .subjects.map((x) => [x.completed, x.total]),
      [
        [1, 2],
        [1, 2],
      ],
    );

    await action(1, "organize", { subjectId, title: "Systems", direction: -1 });
    assert.equal((await read(b, 1)).subjects[0].title, "Systems");
    await action(1, "organize", { subjectId, archived: true });
    assert.equal((await read(a, 2)).subjects.length, 1);
    await action(1, "organize", { subjectId, archived: false });
    assert.equal(
      (await read(b, 2, { subject: subjectId })).items.find(
        (row) => row.id === itemId,
      ).doneBy[0],
      2,
    );

    const labCatalog = await read(a, 1, { catalog: "1" });
    assert.ok(labCatalog.labs.some((lab) => lab.id === "system_design"));
    const { subjectId: labId } = await action(1, "import", {
      source: "lab",
      sourceId: "dsa",
      resourceIds: ["arrays"],
    });
    const importedLab = await read(b, 2, { subject: labId });
    assert.deepEqual(importedLab.items[0].doneBy, [2]);
    await action(
      1,
      "import",
      { source: "lab", sourceId: "dsa", resourceIds: ["unshared"] },
      422,
    );

    assert.equal((await read(a, 2, { catalog: "1" })).classes.length, 0);
    await read(
      a,
      2,
      { catalog: "1", source: "lms", sourceId: "class-synthetic" },
      404,
    );
    const { requestId } = await action(2, "request", {
      kind: "class",
      title: "Systems class",
      description: "Build a service",
      objectives: "Learn design",
    });
    const queue = await api(b, 3, v2 + "?review=classes");
    assert.equal(queue.requests[0].id, requestId);
    await action(1, "review", { requestId, status: "approved" }, 403);
    await action(3, "review", {
      requestId,
      status: "changes",
      response: "Add context",
    });
    await action(2, "revise-request", {
      requestId,
      kind: "class",
      title: "Systems class",
      description: "Build a service",
      objectives: "Learn design",
      context: "Queues",
    });
    await action(3, "review", { requestId, status: "approved" });
    const { subjectId: classId } = await action(3, "review", {
      requestId,
      status: "linked",
      classId: "synthetic-class",
    });
    assert.equal((await read(b, 2, { subject: classId })).items.length, 0);
    const lesson = (await read(a, 1, { subject: classId })).items[0];
    assert.equal(lesson.title, "Synthetic lesson");
    assert.equal(lesson.eligibleCount, 1);
    await action(
      2,
      "complete",
      { subjectId: classId, itemId: lesson.id, completed: true },
      404,
    );
    await action(1, "complete", {
      subjectId: classId,
      itemId: lesson.id,
      completed: true,
    });
    assert.deepEqual(
      (await read(b, 1, { subject: classId })).items[0].doneBy,
      [1],
    );

    const reminder = {
      mode: "quick",
      userId: 2,
      requestId: "quick-test-1",
      subjectId,
      itemId,
    };
    await action(4, "nudge", reminder, 403);
    await action(1, "nudge", { ...reminder, userId: 1 }, 422);
    await action(1, "nudge", { ...reminder, userId: 4 }, 409);
    await action(
      1,
      "nudge",
      { ...reminder, mode: "personal", message: "word ".repeat(80) },
      422,
    );
    await action(2, "preferences", { muted: true, optedIn: false });
    await action(1, "nudge", reminder, 409);
    await action(2, "preferences", {
      muted: false,
      optedIn: true,
      quietStart: "00:00",
      quietEnd: "23:59",
      timezone: "UTC",
    });
    assert.deepEqual(await action(1, "nudge", reminder), { sent: 1 });
    assert.deepEqual(await action(1, "nudge", reminder, 200, b), { sent: 1 });
    await action(
      1,
      "nudge",
      { ...reminder, requestId: "quick-test-2" },
      429,
      b,
    );
    await action(2, "nudge", {
      mode: "personal",
      userId: 1,
      requestId: "personal-test",
      message: "word ".repeat(79),
    });

    const persisted = new DatabaseSync(join(remote, dbName), {
      readOnly: true,
    });
    const notices = persisted
      .prepare(
        "SELECT n.id,n.link FROM lms_notifications n JOIN lms_notification_recipients r ON r.notification_id=n.id WHERE n.title LIKE 'Study reminder%' ORDER BY n.created_at",
      )
      .all();
    assert.equal(notices.length, 2);
    assert.equal(new URL(notices[0].link, a).searchParams.get("item"), itemId);
    assert.equal(
      new URL(notices[0].link, a).searchParams.get("subject"),
      subjectId,
    );
    assert.equal(
      persisted
        .prepare(
          "SELECT COUNT(*) AS count FROM study_group_subjects WHERE source='legacy'",
        )
        .get().count,
      2,
    );
    assert.equal(
      persisted
        .prepare(
          "SELECT completed FROM lms_user_progress WHERE user_id=1 AND lesson_id='lesson'",
        )
        .get().completed,
      1,
    );
    persisted.close();

    if (process.env.STUDY_GROUPS_PLAYWRIGHT) {
      await t.test(
        "mobile and desktop navigation, analytics and reminder sheet",
        async () => {
          const { chromium } = await import(
            pathToFileURL(process.env.STUDY_GROUPS_PLAYWRIGHT).href
          );
          const browser = await chromium.launch({
            executablePath: process.env.STUDY_GROUPS_CHROMIUM || undefined,
            args: [
              "--use-fake-device-for-media-stream",
              "--use-fake-ui-for-media-stream",
            ],
          });
          try {
            for (const [width, theme] of [
              [320, "dark"],
              [390, "dark"],
              [1440, "light"],
            ]) {
              const context = await browser.newContext({
                viewport: { width, height: 850 },
                colorScheme: theme,
                reducedMotion: width === 320 ? "reduce" : "no-preference",
              });
              await context.addInitScript(
                ({ token, theme, width }) => {
                  localStorage.setItem("labninja.auth.token.v1", token);
                  localStorage.setItem("lab-ninja-theme", theme);
                  // The app-wide daily practice prompt depends on the runner's
                  // local time and can cover the Study Groups controls.
                  localStorage.setItem(
                    "labninja.notification_prefs.v1",
                    JSON.stringify({ dailyReminder: false }),
                  );
                  // This test exercises the server-transcription fallback. Headless
                  // Chromium may expose SpeechRecognition without providing a
                  // functioning speech service, so hide it for the call viewport.
                  if (width === 390) {
                    Object.defineProperty(window, "SpeechRecognition", {
                      configurable: true,
                      value: undefined,
                    });
                    Object.defineProperty(window, "webkitSpeechRecognition", {
                      configurable: true,
                      value: undefined,
                    });
                  }
                },
                { token: jwt(1), theme, width },
              );
              const page = await context.newPage();
              page.setDefaultTimeout(12000);
              page.setDefaultNavigationTimeout(30000);
              const errors = [];
              page.on("pageerror", (error) => errors.push(error.message));
              page.on("requestfailed", (request) =>
                errors.push(request.url() + " " + request.failure()?.errorText),
              );
              await page.goto(a + "/dsa-lab/study-groups?group=" + groupId, {
                waitUntil: "domcontentloaded",
              });
              try {
                await page
                  .getByRole("button", { name: "Group Dashboard", exact: true })
                  .click();
              } catch (error) {
                const body = (await page.locator("body").innerText()).slice(
                  0,
                  1600,
                );
                throw new Error(
                  [error.message, page.url(), body, ...errors].join("\n"),
                );
              }
              await page
                .getByRole("heading", { name: "Group dashboard", exact: true })
                .waitFor();
              await page
                .getByRole("table", { name: "Member performance" })
                .waitFor();
              assert.ok(
                await page.evaluate(
                  () =>
                    document.documentElement.scrollWidth <= window.innerWidth,
                ),
                "dashboard stays inside viewport",
              );
              await page
                .getByRole("progressbar", { name: "Group completion" })
                .waitFor();
              if (width === 320) {
                const overview = page.getByRole("button", {
                  name: "Group Dashboard",
                });
                const before = await overview.boundingBox();
                await page
                  .getByRole("button", { name: "Synthetic class" })
                  .scrollIntoViewIfNeeded();
                const after = await overview.boundingBox();
                assert.equal(
                  after.x,
                  before.x,
                  "dashboard is pinned beside the subject scroller",
                );
                assert.ok(after.x + after.width <= width);
              }
              if (width === 390) {
                await page
                  .getByRole("button", { name: "More navigation" })
                  .click();
                const launcher = page.getByRole("region", { name: "Apps" });
                await launcher
                  .getByRole("link", { name: "Study Groups" })
                  .waitFor();
                const appNames = await launcher
                  .locator(".app-tile-label")
                  .allTextContents();
                assert.equal(
                  appNames[appNames.indexOf("AI LMS") + 1],
                  "Study Groups",
                );
                assert.equal(appNames.at(-1), "Video Gen");
                await checkMobileCall(page, a);
              }
              await page
                .getByRole("combobox", { name: "Progress calculation" })
                .selectOption("item");
              await page
                .getByRole("button", { name: "Remind Learner", exact: true })
                .click();
              const reminderSheet = page.getByRole("dialog", {
                name: "Remind Learner",
              });
              await reminderSheet
                .getByRole("combobox", { name: "Reminder", exact: true })
                .selectOption("personal");
              await reminderSheet
                .getByRole("textbox", { name: "Message" })
                .fill("word ".repeat(80));
              assert.equal(
                await reminderSheet
                  .getByRole("button", { name: "Send reminder" })
                  .isDisabled(),
                true,
              );
              await page.keyboard.press("Escape");
              await page
                .getByRole("button", { name: "Systems", exact: true })
                .click();
              await page
                .getByRole("heading", { name: "Event queues" })
                .waitFor();
              await page
                .getByRole("button", { name: "Add Subject", exact: true })
                .click();
              const addSheet = page.getByRole("dialog", {
                name: "Add subject",
              });
              await addSheet
                .getByRole("combobox", {
                  name: "How would you like to add a subject?",
                })
                .selectOption("lab");
              await addSheet
                .getByRole("combobox", { name: "Lab", exact: true })
                .selectOption("dsa");
              await addSheet.getByText("1 selected").waitFor();
              await page.keyboard.press("Escape");
              await page.goto(
                a +
                  "/study-groups?group=" +
                  groupId +
                  "&subject=" +
                  subjectId +
                  "&item=" +
                  itemId,
                { waitUntil: "domcontentloaded" },
              );
              await page
                .getByRole("dialog", { name: "Event queues" })
                .getByText("What are the tradeoffs?")
                .waitFor();
              assert.ok(
                await page.evaluate(
                  () =>
                    document.documentElement.scrollWidth <= window.innerWidth,
                ),
                "subject stays inside viewport",
              );
              await page.goto(a + "/study-groups", {
                waitUntil: "domcontentloaded",
              });
              const directoryTitle = await page
                .getByRole("heading", {
                  name: "Study groups",
                  exact: true,
                  level: 1,
                })
                .boundingBox();
              const header = await page.locator(".app-header").boundingBox();
              assert.ok(
                directoryTitle.y >= header.y + header.height,
                "title clears the fixed header",
              );
              const search = page.getByRole("searchbox", {
                name: "Search groups",
              });
              await search.fill("xyz does not match");
              await page
                .getByRole("heading", { name: "No matching groups" })
                .waitFor();
              await page.getByRole("button", { name: "Clear search" }).click();
              await page
                .getByRole("heading", { name: "Existing group", exact: true })
                .waitFor();
              const openCreate = page.getByRole("button", {
                name: "Create group",
                exact: true,
              });
              await openCreate.click();
              const createSheet = page.getByRole("dialog", {
                name: "Create group",
              });
              await createSheet
                .getByRole("textbox", { name: "Group name" })
                .fill("Keyboard draft");
              await page.keyboard.press("Escape");
              await createSheet.waitFor({ state: "hidden" });
              assert.ok(
                await openCreate.evaluate(
                  (control) => control === document.activeElement,
                ),
              );
              await context.close();
            }
          } finally {
            await browser.close();
          }
        },
      );
    }

    writeFileSync(join(remote, "OFFLINE-worker-a"), "");
    await action(1, "create-subject", { title: "Unconfirmed" }, 503);
    assert.ok(
      (await read(b, 1)).subjects.every(
        (subject) => subject.title !== "Unconfirmed",
      ),
    );
  },
);
