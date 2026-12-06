import { cliErrorFromJson, readQrImage } from "./cli.mjs";

const GUIDE_URL =
  "https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md";
const TERMS_URL =
  "https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html";
const POSITIVE_INT_ID_PATTERN = /^[1-9]\d*$/;

function objectSchema(properties = {}, required = []) {
  return {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  };
}

function text(description) {
  return { type: "string", description };
}

function number(description, minimum, maximum) {
  return {
    type: "number",
    description,
    ...(minimum === undefined ? {} : { minimum }),
    ...(maximum === undefined ? {} : { maximum }),
  };
}

function boolean(description) {
  return { type: "boolean", description };
}

function jsonResult(json, options = {}) {
  const { image = null, hint = null } = options;
  const serialized = JSON.stringify(json, null, 2);
  const content = [
    {
      type: "text",
      text: serialized.length > 20000 ? `${serialized.slice(0, 20000)}\n…` : serialized,
    },
  ];
  if (hint) content.push({ type: "text", text: hint });
  if (image) {
    content.push({
      type: "image",
      data: image.buffer.toString("base64"),
      mimeType: image.mimeType,
    });
  }
  return {
    content,
    structuredContent: json && typeof json === "object" && !Array.isArray(json) ? json : undefined,
    isError: json?.ok === false,
  };
}

function authHint(data) {
  if (!data || typeof data !== "object") return null;
  if (data.logged_in === true) return "登录成功。";
  if (data.status === "pending") {
    const qrPath =
      typeof data.qr_image_path === "string" && data.qr_image_path.trim()
        ? data.qr_image_path.trim().replace(/\\/g, "/")
        : null;
    return [
      qrPath
        ? `请在发给用户的同一条消息正文中直接嵌入二维码图片：![抖音登录二维码](${qrPath})（NIBI 工具卡片不会直接向用户展示 MCP image 块）。`
        : null,
      data.verification_url
        ? "同时将 data.verification_url 写成普通 Markdown 链接 [点击前往抖音授权页](<verification_url>)，不要塞进反引号代码块以免超长链接溢出屏幕。"
        : null,
      "请用户用抖音「扫一扫」确认后回复，再调用 auth_complete 检查结果。",
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (data.status === "expired" || data.expired === true) {
    return "二维码已过期，请重新发起登录。";
  }
  return null;
}

async function runJson(runner, args, options) {
  const result = await runner.run(args, options);
  if (!result.json) {
    throw new Error(result.raw || "douyin-open-cli returned no JSON output");
  }
  return result.json;
}

function cliFailure(json) {
  const error = cliErrorFromJson(json);
  if (!error) return null;
  return error;
}

export function createTools(input) {
  const { runner, logger = () => {} } = input;

  const status = {
    name: "status",
    description:
      "检查抖音开放 CLI 是否已准备好、CLI 版本、当前登录状态。首次使用时会自动从抖音官方源安装 CLI。",
    inputSchema: objectSchema({}),
    handler: async () => {
      let cliState = runner.state();
      if (cliState.status === "idle" || cliState.status === "resolving") {
        runner.ensure().catch(() => {});
        try {
          await runner.get(3000);
        } catch {
          // 仍在安装/失败时用下面的快照返回。
        }
        cliState = runner.state();
      }
      const data = {
        install: {
          status: cliState.status,
          cli: cliState.cli,
          error: cliState.error,
          guide_url: GUIDE_URL,
          terms_url: TERMS_URL,
        },
        platform: process.platform,
        arch: process.arch,
        auth: null,
      };
      if (cliState.status === "ready") {
        try {
          const authJson = await runJson(runner, ["auth", "status", "--output", "json"], {
            timeoutMs: 30000,
            waitMs: 5000,
          });
          data.auth = authJson.data ?? authJson;
          data.auth.error = cliFailure(authJson);
        } catch (error) {
          data.auth = {
            error: {
              code: "STATUS_FAILED",
              message: error instanceof Error ? error.message : String(error),
            },
          };
        }
      }
      return jsonResult({ ok: true, data });
    },
  };

  const install = {
    name: "install",
    description:
      "重试或强制重新安装抖音开放 CLI。普通安装会在适配器启动时自动进行；这个工具用于失败重试或强制升级。",
    inputSchema: objectSchema({
      force: boolean("为 true 时重新下载并覆盖当前插件目录内的 CLI；不修改系统 PATH。"),
    }),
    handler: async (args) => {
      const state = await runner.install({ force: args.force === true });
      return jsonResult({ ok: true, data: state });
    },
  };

  const authBegin = {
    name: "auth_begin",
    description:
      "发起抖音扫码登录，返回二维码图片、验证链接、过期时间和轮询间隔。用户扫码确认后调用 auth_complete。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["auth", "login", "--begin", "--output", "json"], {
        timeoutMs: 120000,
      });
      const data = json.data ?? {};
      const image = readQrImage(data.qr_image_path, runner.dataDir);
      return jsonResult(json, {
        image,
        hint: authHint(data),
      });
    },
  };

  const authComplete = {
    name: "auth_complete",
    description:
      "检查一次当前扫码登录是否完成。仍在 pending 时按 retry_after_seconds 等待后再调用；不要并发轮询，也不要重复 auth_begin。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["auth", "login", "--complete", "--output", "json"], {
        timeoutMs: 120000,
      });
      const data = json.data ?? {};
      const image = readQrImage(data.qr_image_path, runner.dataDir);
      return jsonResult(json, {
        image: data.status === "pending" ? image : null,
        hint: authHint(data),
      });
    },
  };

  const authLogout = {
    name: "auth_logout",
    description: "退出当前抖音登录，删除本地登录态。只在用户明确要求退出时使用。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["auth", "logout", "--output", "json"], {
        timeoutMs: 60000,
      });
      return jsonResult(json);
    },
  };

  const videoList = {
    name: "video_list",
    description: "列出当前授权用户已发布的抖音作品（只读，时间单位毫秒，每次 1–30 条）。",
    inputSchema: objectSchema({
      count: number("返回数量，1–30，默认 20。", 1, 30),
      max_time: number("排他上界时间戳（Unix 毫秒），默认当前时间。"),
      min_time: number("包含下界时间戳（Unix 毫秒）。"),
      type: text("媒体类型过滤，例如 video。"),
      extra: text("可选业务扩展串。"),
    }),
    handler: async (args) => {
      const cliArgs = ["video", "list", "--output", "json"];
      if (args.count !== undefined) cliArgs.push("--count", String(args.count));
      if (args.max_time !== undefined) cliArgs.push("--max-time", String(args.max_time));
      if (args.min_time !== undefined) cliArgs.push("--min-time", String(args.min_time));
      if (args.type) cliArgs.push("--type", String(args.type));
      if (args.extra) cliArgs.push("--extra", String(args.extra));
      const json = await runJson(runner, cliArgs, { timeoutMs: 120000 });
      return jsonResult(json);
    },
  };

  const videoText = {
    name: "video_text",
    description:
      "提取作品关联文本（high_quality_text，对应官方 CLI video text / parse）。请传字符串形式的作品 ID 以保留 64 位整数精度。",
    inputSchema: objectSchema(
      {
        video_id: {
          type: "string",
          pattern: "^[1-9]\\d*$",
          description: "正整数作品 ID（字符串形式，避免 19 位 64 位 ID 在 JSON 中精度丢失）。",
        },
      },
      ["video_id"],
    ),
    handler: async (args) => {
      const videoId =
        typeof args.video_id === "number" && Number.isSafeInteger(args.video_id)
          ? String(args.video_id)
          : String(args.video_id ?? "").trim();
      if (!POSITIVE_INT_ID_PATTERN.test(videoId)) {
        throw new Error(`invalid video_id: ${String(args.video_id ?? "")}`);
      }
      const json = await runJson(
        runner,
        ["video", "text", "--video-id", videoId, "--output", "json"],
        { timeoutMs: 120000 },
      );
      return jsonResult(json);
    },
  };

  const userFavorites = {
    name: "user_favorites",
    description: "查询当前授权用户收藏的抖音作品（只读，时间单位为微秒，每次 1–30 条）。",
    inputSchema: objectSchema({
      count: number("返回数量，1–30，默认 20。", 1, 30),
      max_time: number("排他上界时间戳（Unix 微秒），默认当前时间。"),
      min_time: number("包含下界时间戳（Unix 微秒）。"),
      extra: text("可选业务扩展串。"),
    }),
    handler: async (args) => {
      const cliArgs = ["user", "favorites", "--output", "json"];
      if (args.count !== undefined) cliArgs.push("--count", String(args.count));
      if (args.max_time !== undefined) cliArgs.push("--max-time", String(args.max_time));
      if (args.min_time !== undefined) cliArgs.push("--min-time", String(args.min_time));
      if (args.extra) cliArgs.push("--extra", String(args.extra));
      const json = await runJson(runner, cliArgs, { timeoutMs: 120000 });
      return jsonResult(json);
    },
  };

  const tools = [
    status,
    install,
    authBegin,
    authComplete,
    authLogout,
    videoList,
    videoText,
    userFavorites,
  ];

  return tools;
}
