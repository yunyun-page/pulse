"use client";

import { ko } from "@/lib/i18n/dictionaries/ko";
import { DigestClient, type DigestClientEntry } from "./DigestClient";
import type { Domain } from "@/lib/types";

export function DigestClientKo(props: {
  domain: Domain;
  entries: DigestClientEntry[];
  evaluatorModel: string;
}) {
  return <DigestClient {...props} locale="ko" dict={ko} />;
}
