"use client";

import { useReader } from "@/components/useReader";
import type { RoleSlug } from "@/lib/roles";

/** The reader's role, or engineers until they choose. The choice is the same one the rest of the site uses. */
export const useCalendarRole = (): RoleSlug => useReader().role ?? "engineer";
