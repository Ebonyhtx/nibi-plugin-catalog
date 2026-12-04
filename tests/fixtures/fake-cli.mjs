import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const ok = (data) => emit({ ok: true, data, meta: { schema_version: "1" } });
const fail = (code, message) =>
  emit({ ok: false, error: { code, message, retryable: false }, meta: { schema_version: "1" } });

if (args.includes("--version")) {
  console.log("douyin-open-cli version 1.0.1");
  process.exit(0);
}

const [group, command] = args;

if (group === "auth" && command === "status") {
  ok({
    logged_in: false,
    credential_status: "missing",
    missing_scopes: ["video.create"],
    reauthorization_required: true,
  });
} else if (group === "auth" && command === "login" && args.includes("--begin")) {
  const qrPath = process.env.FAKE_QR_PATH;
  if (qrPath && process.env.FAKE_QR_BASE64) {
    writeFileSync(qrPath, Buffer.from(process.env.FAKE_QR_BASE64, "base64"));
  }
  ok({
    status: "pending",
    qr_image_path: qrPath,
    retry_after_seconds: 1,
    verification_url: "https://example.invalid/verify",
  });
} else if (group === "auth" && command === "login" && args.includes("--complete")) {
  ok({ status: "pending", retry_after_seconds: 1 });
} else if (group === "auth" && command === "logout") {
  ok({ logged_out: true });
} else if (group === "video" && command === "list") {
  ok({ items: [{ id: "1", title: "demo" }], count: args.includes("--count") ? Number(args[args.indexOf("--count") + 1]) : 20 });
} else if (group === "video" && command === "get") {
  ok({ id: Number(args[args.indexOf("--video-id") + 1]) });
} else if (group === "video" && command === "publish") {
  ok({
    args,
    confirmed: args.includes("--yes"),
    dry_run: args.includes("--dry-run"),
  });
} else if (group === "search") {
  ok({
    kind: command,
    keyword: args[args.indexOf("--keyword") + 1],
    items: [],
  });
} else if (group === "user" && command === "profile") {
  ok({ nickname: "tester" });
} else if (group === "user" && command === "follower-count") {
  ok({ follower_count: 42 });
} else {
  fail("UNKNOWN_COMMAND", `unknown fake command: ${args.join(" ")}`);
  process.exitCode = 1;
}
