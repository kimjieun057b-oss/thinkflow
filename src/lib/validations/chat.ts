import { z } from "zod";

export const addNoteSchema = z.object({
  type: z.literal("note"),
  text: z.string().trim().min(1, "내용을 입력해 주세요.").max(4000),
});

export const addCardCitationSchema = z.object({
  type: z.literal("card_citation"),
  cardId: z.string().min(1),
  note: z.string().trim().max(4000).optional(),
});

export const addChatEntrySchema = z.discriminatedUnion("type", [
  addNoteSchema,
  addCardCitationSchema,
]);
