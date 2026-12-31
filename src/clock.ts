import { Temporal } from "temporal-polyfill-lite";

export type Clock = () => number;

export const systemClock: Clock = () => Math.floor(Temporal.Now.instant().epochMilliseconds / 1000);
