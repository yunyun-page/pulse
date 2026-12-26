"use client";

import { en } from "@/lib/i18n/dictionaries/en";
import {
  UpdateFeedClient,
  type UpdateFeedClientProps,
} from "./UpdateFeedClient";

export type UpdateFeedClientEnProps = Omit<
  UpdateFeedClientProps,
  "locale" | "dict"
>;

export function UpdateFeedClientEn(props: UpdateFeedClientEnProps) {
  return <UpdateFeedClient {...props} locale="en" dict={en} />;
}
