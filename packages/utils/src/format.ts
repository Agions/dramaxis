/**
 * 通用时间与错误消息格式化工具（供前端 Hooks 与组件共享）
 */

/**
 * 将秒数格式化为 `mm:ss`（非法或负值按 0 处理）
 */
export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * 从未知异常中提取可读错误文案
 */
export function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

/** 文件路径 basename (跨平台分隔符) */
export function basename(path: string): string {
  return path.split(/[/\\]/).pop() ?? path;
}

/**
 * 精简后端/网络错误文本，避免原始 JSON 堆栈或重复前缀撑爆 Toast
 */
export function summarizeErrorMessage(raw: string, maxLen = 80): string {
  let msg = raw
    .replace(/^(连通失败|连接失败|测试异常|连通异常)[:：]\s*/g, "")
    .replace(/^(连通失败|连接失败|测试异常|连通异常)[:：]\s*/g, "")
    .trim();

  if (/401|invalid_api_key|incorrect api key/i.test(msg)) {
    return "API Key 无效或未授权，请在「设置」中核对密钥";
  }
  if (/403|forbidden/i.test(msg)) {
    return "接口拒绝访问 (403)，请检查账号权限或额度";
  }
  if (/429|rate limit/i.test(msg)) {
    return "请求频率或并发超限 (429)，请稍后重试";
  }
  if (/timeout|timed out/i.test(msg)) {
    return "请求超时，请检查网络或代理配置";
  }

  // 若包含嵌套 JSON {"error":{"message":"..."}}，优先提取可读 message
  const jsonMsgMatch = /"message"\s*:\s*"([^"]+)"/.exec(msg);
  if (jsonMsgMatch?.[1]) {
    msg = jsonMsgMatch[1].replace(/https?:\/\/\S+/g, "").trim();
  }

  return msg.length > maxLen ? `${msg.slice(0, maxLen)}…` : msg;
}
