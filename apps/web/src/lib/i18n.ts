export type LocaleCode = "en" | "ka";

const DICTIONARY: Record<LocaleCode, Record<string, string>> = {
  en: {
    "nav.discover": "Discover",
    "nav.news": "News",
    "nav.companion": "AI",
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
    "nav.explore": "Explore",
    "nav.people": "Actors & Directors",
    "nav.members": "Members",
    "nav.search": "Search",
    "nav.profile": "Profile",
    "nav.settings": "Edit Profile & Settings",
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
    "discover.badge": "Curated Cinema Catalog",
    "discover.searchPlaceholder": "Search 900+ films & series (typo tolerant — press / to focus)...",
    "discover.allTypes": "All",
    "discover.movies": "Movies",
    "discover.series": "TV Series",
    "discover.filters": "Filters",
    "discover.clearAll": "Clear all",
    "discover.exploreTitle": "Explore Title",
    "discover.watchlist": "Watchlist",
    "discover.inWatchlist": "In Watchlist",
  },
  ka: {
    "nav.discover": "აღმოაჩინე",
    "nav.news": "სიახლეები",
    "nav.companion": "AI",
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
    "nav.explore": "მეტი",
    "nav.people": "მსახიობები და რეჟისორები",
    "nav.members": "წევრები",
    "nav.search": "ძებნა",
    "nav.profile": "პროფილი",
    "nav.settings": "პროფილის რედაქტირება",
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
    "discover.badge": "კინოსა და სერიალების კატალოგი",
    "discover.searchPlaceholder": "მოძებნე 900+ ფილმი და სერიალი (დააჭირე / ძებნისთვის)...",
    "discover.allTypes": "ყველა",
    "discover.movies": "ფილმები",
    "discover.series": "სერიალები",
    "discover.filters": "ფილტრები",
    "discover.clearAll": "გასუფთავება",
    "discover.exploreTitle": "დეტალურად",
    "discover.watchlist": "სანახავში",
    "discover.inWatchlist": "დამატებულია",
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
