"use client";

import { ko } from "@/lib/i18n/dictionaries/ko";
import {
  UpdateFeedClient,
  type UpdateFeedClientProps,
} from "./UpdateFeedClient";

export type UpdateFeedClientKoProps = Omit<
  UpdateFeedClientProps,
  "locale" | "dict"
>;

export function UpdateFeedClientKo(props: UpdateFeedClientKoProps) {
  return <UpdateFeedClient {...props} locale="ko" dict={ko} />;
}
