"use client";

import { en } from "@/lib/i18n/dictionaries/en";
import { DigestClient, type DigestClientEntry } from "./DigestClient";
import type { Domain } from "@/lib/types";

export function DigestClientEn(props: {
  domain: Domain;
  entries: DigestClientEntry[];
  evaluatorModel: string;
}) {
  return <DigestClient {...props} locale="en" dict={en} />;
}
