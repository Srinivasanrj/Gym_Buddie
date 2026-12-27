import type { CoachReply, Slot, Persona } from '@coachmate/rules';
import type { Spend } from './usage.ts';

export type Turn = { role: 'user' | 'coach'; text: string };
export type Style = 'friendly' | 'strict' | 'funny';
export type Ask = { persona?: Persona | null; style: Style; facts: string[]; messages: Turn[]; options?: { gym: string[]; home: string[] } }; // options: the exercises this user may do. With it, the buddy can also remember things and make workouts
export type PlanAsk = { facts: string[]; workouts: { id: string; focus: string; slots: Slot[] }[] };
export type Choice = { id: string; exercises: string[]; why: string };
export type SummaryAsk = { style: Style; facts: string[] };
export class NoKeyError extends Error {}

// The only things the rest of the server knows about AI. To change provider, write other ones of these.
export interface CoachModel { reply(ask: Ask, spend?: Spend): Promise<CoachReply> }
export interface PlanModel { plan(ask: PlanAsk, spend?: Spend): Promise<Choice[]>; summary(ask: SummaryAsk, spend?: Spend): Promise<string> }
