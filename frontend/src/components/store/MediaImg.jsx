import { useState } from "react";
import { mediaUrl } from "@/lib/api";
import { ImageOff } from "lucide-react";

export const MediaImg = ({ id, size = "thumb", alt = "", className = "", eager = false, ...rest }) => {
  const [failed, setFailed] = useState(false);
  if (!id || failed) {
    return (
      <div className={`flex items-center justify-center bg-cream text-sand ${className}`} aria-label={alt || "No image"}>
        <ImageOff className="h-6 w-6" />
      </div>
    );
  }
  return (
    <img src={mediaUrl(id, size)} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async"
      onError={() => setFailed(true)} className={`object-cover ${className}`} {...rest} />
  );
};
