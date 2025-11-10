import { useEffect, useState } from "react";
import type { User } from "firebase/auth";

import Avatar1 from "../assets/avatar/av1.svg";
import Avatar2 from "../assets/avatar/av2.svg";
import Avatar3 from "../assets/avatar/av3.svg";
import Avatar4 from "../assets/avatar/av4.svg";
import Avatar5 from "../assets/avatar/av5.svg";
import Avatar6 from "../assets/avatar/av6.svg";
import Avatar7 from "../assets/avatar/avt1.png";
import Avatar8 from "../assets/avatar/avt2.png";
import Avatar9 from "../assets/avatar/avt3.png";
import Avatar10 from "../assets/avatar/avt4.png";
import Avatar11 from "../assets/avatar/avt5.png";

const AVATARS = [
  Avatar1,
  Avatar2,
  Avatar3,
  Avatar4,
  Avatar5,
  Avatar6,
  Avatar7,
  Avatar8,
  Avatar9,
  Avatar10,
  Avatar11,
];

const pickRandomIndex = () => Math.floor(Math.random() * AVATARS.length);

export const useUserAvatar = (user: User | null) => {
  const [avatarIndex, setAvatarIndex] = useState<number | null>(null);

  useEffect(() => {
    const identity = user?.uid ?? user?.email ?? null;
    if (!identity) {
      setAvatarIndex(null);
      return;
    }

    const sessionKey = `pt_menu_avatar_${identity}`;

    try {
      const stored = window.sessionStorage.getItem(sessionKey);
      if (stored) {
        const parsed = Number(stored);
        if (Number.isInteger(parsed) && parsed >= 0 && parsed < AVATARS.length) {
          setAvatarIndex(parsed);
          return;
        }
      }
      const next = pickRandomIndex();
      window.sessionStorage.setItem(sessionKey, String(next));
      setAvatarIndex(next);
    } catch (error) {
      console.error("No se pudo persistir el avatar", error);
      setAvatarIndex((prev) => (prev ?? pickRandomIndex()));
    }
  }, [user?.uid, user?.email]);

  const avatarSrc = avatarIndex !== null ? AVATARS[avatarIndex] : null;
  return { avatarSrc };
};
