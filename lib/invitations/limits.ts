// Apart from the other files, because the browser also needs them
export const INVITATION_LIMITS = { childName: 40, message: 300, phone: 30, cards: 20, age: 99 } as const;
export const PHOTOS_PER_CARD = 2;

export const INVITATION_STYLES = { party: "Fête", photos: "Grandes photos", poster: "Affiche", ticket: "Billet" } as const;
export type InvitationStyle = keyof typeof INVITATION_STYLES;
export const DEFAULT_STYLE: InvitationStyle = "party";
