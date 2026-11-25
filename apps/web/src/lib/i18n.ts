export type LocaleCode = "en" | "ka";

const DICTIONARY: Record<LocaleCode, Record<string, string>> = {
  en: {
    "nav.discover": "Discover",
    "nav.companion": "AI Companion",
    "nav.community": "Community",
    "nav.clubs": "Clubs & Nights",
    "nav.diary": "Cinema Diary",
    "nav.collections": "Collections",
    "nav.library": "Library",
    "nav.calendar": "Calendar",
    "nav.plans": "Plans",
    "nav.developers": "Developers",
    "nav.admin": "Admin",
    "nav.moderation": "Moderation",
    "nav.signIn": "Sign in",
    "nav.signUp": "Create account",
    "nav.signOut": "Sign out",
    "clubs.title": "Film Clubs, Movie Nights & Milestones",
    "clubs.subtitle":
      "Join film clubs, schedule spoiler-safe discussions, plan legal cinema outings with polls & RSVPs, and track optional milestones.",
    "clubs.createClub": "Create Film Club",
    "clubs.join": "Join Club",
    "clubs.joined": "Member",
    "clubs.planOuting": "Plan Movie Night Outing",
    "clubs.milestones": "Optional Milestones & Badges",
    "clubs.rsvpGoing": "Going",
    "clubs.rsvpMaybe": "Maybe",
  },
  ka: {
    "nav.discover": "აღმოაჩინე",
    "nav.companion": "AI ასისტენტი",
    "nav.community": "საზოგადოება",
    "nav.clubs": "კლუბები",
    "nav.diary": "კინოდღიური",
    "nav.collections": "კოლექციები",
    "nav.library": "ბიბლიოთეკა",
    "nav.calendar": "კალენდარი",
    "nav.plans": "პაკეტები",
    "nav.developers": "დეველოპერები",
    "nav.admin": "ადმინი",
    "nav.moderation": "მოდერაცია",
    "nav.signIn": "შესვლა",
    "nav.signUp": "რეგისტრაცია",
    "nav.signOut": "გასვლა",
    "clubs.title": "კინოკლუბები, კინოსაღამოები და მიღწევები",
    "clubs.subtitle":
      "შემოუერთდი კინოკლუბებს, დაგეგმე დისკუსიები, მოაწყვე კინოგასვლები გამოკითხვებით და ნახე შენი ბეჯები.",
    "clubs.createClub": "კინოკლუბის შექმნა",
    "clubs.join": "გაწევრიანება",
    "clubs.joined": "წევრი",
    "clubs.planOuting": "კინოსაღამოს დაგეგმვა",
    "clubs.milestones": "მიღწევები და ბეჯები (არასავალდებულო)",
    "clubs.rsvpGoing": "მოვდივარ",
    "clubs.rsvpMaybe": "შეიძლება",
  },
};

export function t(locale: LocaleCode, key: string): string {
  return DICTIONARY[locale]?.[key] ?? DICTIONARY.en[key] ?? key;
}

export function formatMoneyMinor(minor: number, currencyCode: string, locale: LocaleCode): string {
  const major = (minor / 100).toFixed(2);
  if (currencyCode === "GEL") return `${major} ₾`;
  if (currencyCode === "EUR") return `€${major}`;
  if (currencyCode === "GBP") return `£${major}`;
  return locale === "ka" ? `${major} USD` : `$${major}`;
}
