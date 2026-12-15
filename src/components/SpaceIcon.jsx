import React from "react";
import {
  Folder,
  Sparkles,
  Code,
  Utensils,
  MapPin,
  ShoppingBag,
  PlayCircle,
  BookOpen,
  Briefcase,
  Heart,
  Lightbulb,
  Globe,
} from "lucide-react";

const SpaceIcon = ({ iconKey = "folder", size = 14, className = "" }) => {
  switch (iconKey) {
    case "sparkles":
      return <Sparkles size={size} className={className} aria-hidden="true" />;
    case "code":
      return <Code size={size} className={className} aria-hidden="true" />;
    case "utensils":
      return <Utensils size={size} className={className} aria-hidden="true" />;
    case "map-pin":
      return <MapPin size={size} className={className} aria-hidden="true" />;
    case "shopping-bag":
      return <ShoppingBag size={size} className={className} aria-hidden="true" />;
    case "play-circle":
      return <PlayCircle size={size} className={className} aria-hidden="true" />;
    case "book-open":
      return <BookOpen size={size} className={className} aria-hidden="true" />;
    case "briefcase":
      return <Briefcase size={size} className={className} aria-hidden="true" />;
    case "heart":
      return <Heart size={size} className={className} aria-hidden="true" />;
    case "lightbulb":
      return <Lightbulb size={size} className={className} aria-hidden="true" />;
    case "globe":
      return <Globe size={size} className={className} aria-hidden="true" />;
    default:
      return <Folder size={size} className={className} aria-hidden="true" />;
  }
};

export default SpaceIcon;
