import React, { useState } from "react";
import { isValidProfilePhotoDataUrl } from "../utils/profileImage";

const UserAvatar = ({ displayName, email, photoDataUrl, size = 36, className = "" }) => {
  const [failedSrc, setFailedSrc] = useState(null);

  const label = (typeof displayName === "string" && displayName.trim()) || email || "?";
  const initial = Array.from(label.trim())[0]?.toUpperCase() || "?";
  const showPhoto = isValidProfilePhotoDataUrl(photoDataUrl) && failedSrc !== photoDataUrl;

  if (showPhoto) {
    return (
      <span
        className={`user-avatar user-avatar-photo ${className}`.trim()}
        style={{ width: size, height: size }}
      >
        <img
          src={photoDataUrl}
          alt={label}
          className="user-avatar-img"
          onError={() => setFailedSrc(photoDataUrl)}
        />
      </span>
    );
  }

  return (
    <span className={`user-avatar ${className}`.trim()} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg">
        <circle cx="18" cy="18" r="15" fill="#eef1f1" stroke="#d7dbdd" strokeWidth="1.5" />
        <text
          x="18"
          y="18"
          fontFamily="var(--font-sans)"
          fontSize="13.5"
          fontWeight="500"
          fill="#0b2833"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {initial}
        </text>
      </svg>
    </span>
  );
};

export default UserAvatar;
