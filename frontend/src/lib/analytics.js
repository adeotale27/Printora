import { api } from "@/lib/api";

export const trackEvent = (name, properties = {}) => {
  api.post("/public/analytics/events", { name, properties }).catch(() => {});
};
