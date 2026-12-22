"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { HardHat } from "lucide-react";
import { getStoredUser, getToken, homeRouteForRole } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    const token = getToken();
    const user = getStoredUser();
    if (token && user) {
      router.replace(homeRouteForRole(user.role));
    } else {
      router.replace("/login");
    }
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center text-on-surface p-4">
      <div className="glass-card border border-outline-variant rounded-[20px] px-8 py-6 flex flex-col items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-primary text-on-primary flex items-center justify-center">
          <HardHat className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium text-on-surface-variant">Carregando ServiceSAAS...</p>
      </div>
    </div>
  );
}
