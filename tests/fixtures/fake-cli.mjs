import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const ok = (data) => emit({ ok: true, data, meta: { schema_version: "1" } });
const fail = (code, message) =>
  emit({ ok: false, error: { code, message, retryable: false }, meta: { schema_version: "1" } });

if (args.includes("--version")) {
  const version = process.env.FAKE_CLI_VERSION || "1.0.12";
  console.log(`douyin-open-cli version ${version}`);
  process.exit(0);
}

const [group, command] = args;

if (group === "auth" && command === "status") {
  ok({
    logged_in: false,
    credential_status: "missing",
    missing_scopes: ["user.video.list.info"],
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
  ok({
    items: [{ id: "7612345678901234567", title: "demo" }],
    count: args.includes("--count") ? Number(args[args.indexOf("--count") + 1]) : 20,
  });
} else if (group === "video" && command === "text") {
  ok({
    item_id: args[args.indexOf("--video-id") + 1],
    high_quality_text: "测试视频正文",
  });
} else if (group === "user" && command === "favorites") {
  ok({
    items: [{ id: "7612345678901234567", title: "favorite-demo" }],
    count: args.includes("--count") ? Number(args[args.indexOf("--count") + 1]) : 20,
    args,
  });
} else {
  fail("UNKNOWN_COMMAND", `unknown fake command: ${args.join(" ")}`);
  process.exitCode = 1;
}
