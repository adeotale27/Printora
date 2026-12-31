import { adminApi, api, errMsg, fmtBase, fmtDate, mediaUrl, setCsrf, toMajor, toMinor } from "./api";

describe("API helpers", () => {
  test("normalizes minor and major currency units and preserves empty inputs", () => {
    expect(toMinor("12.345")).toBe(1235);
    expect(toMinor("")).toBeNull();
    expect(toMinor(null)).toBeNull();
    expect(toMajor(1235)).toBe("12.35");
    expect(toMajor(null)).toBe("");
  });

  test("formats currency and dates only when values are present", () => {
    expect(fmtBase(123456)).toContain("1,234.56");
    expect(fmtBase(null)).toBe("");
    expect(fmtDate(null)).toBe("—");
    expect(fmtDate("2026-01-02T03:04:00Z")).toContain("2026");
  });

  test("builds media paths and chooses a useful error message", () => {
    expect(mediaUrl("abc")).toBe("/api/media/abc/large");
    expect(mediaUrl("abc", "thumb")).toBe("/api/media/abc/thumb");
    expect(mediaUrl(null)).toBeNull();
    expect(errMsg({ response: { data: { detail: "Not allowed" } } })).toBe("Not allowed");
    expect(errMsg({ response: { data: { detail: { reason: "hidden" } } }, message: "Request failed" })).toBe("Request failed");
    expect(errMsg({})).toBe("Something went wrong");
  });

  test("adds the CSRF token to admin writes but not reads", () => {
    const requestInterceptor = adminApi.interceptors.request.handlers[0].fulfilled;
    setCsrf("csrf-token");
    const write = requestInterceptor({ method: "post", headers: {} });
    expect(write.headers["X-CSRF-Token"]).toBe("csrf-token");
    const read = requestInterceptor({ method: "get", headers: {} });
    expect(read.headers["X-CSRF-Token"]).toBeUndefined();
    setCsrf("");
    expect(requestInterceptor({ method: "put", headers: {} }).headers["X-CSRF-Token"]).toBeUndefined();
    expect(api.defaults.withCredentials).toBe(true);
  });

  test("preserves unauthorized errors without redirecting from the login page", async () => {
    const rejected = adminApi.interceptors.response.handlers[0].rejected;
    const error = { response: { status: 401 } };
    window.history.pushState({}, "", "/admin/login");
    await expect(rejected(error)).rejects.toBe(error);
    expect(window.location.pathname).toBe("/admin/login");
  });
});
