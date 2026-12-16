export interface Country {
    code: string;
    name: string;
    /** Greek name, shown when the app language is Greek. */
    nameEl: string;
    flag: string;
}

export const COUNTRIES: Country[] = [
    { code: 'GR', name: 'Greece', nameEl: 'Ελλάδα', flag: '\u{1F1EC}\u{1F1F7}' },
    { code: 'CY', name: 'Cyprus', nameEl: 'Κύπρος', flag: '\u{1F1E8}\u{1F1FE}' },
    { code: 'US', name: 'United States', nameEl: 'Ηνωμένες Πολιτείες', flag: '\u{1F1FA}\u{1F1F8}' },
    { code: 'GB', name: 'United Kingdom', nameEl: 'Ηνωμένο Βασίλειο', flag: '\u{1F1EC}\u{1F1E7}' },
    { code: 'CA', name: 'Canada', nameEl: 'Καναδάς', flag: '\u{1F1E8}\u{1F1E6}' },
    { code: 'AU', name: 'Australia', nameEl: 'Αυστραλία', flag: '\u{1F1E6}\u{1F1FA}' },
    { code: 'DE', name: 'Germany', nameEl: 'Γερμανία', flag: '\u{1F1E9}\u{1F1EA}' },
    { code: 'FR', name: 'France', nameEl: 'Γαλλία', flag: '\u{1F1EB}\u{1F1F7}' },
    { code: 'IT', name: 'Italy', nameEl: 'Ιταλία', flag: '\u{1F1EE}\u{1F1F9}' },
    { code: 'ES', name: 'Spain', nameEl: 'Ισπανία', flag: '\u{1F1EA}\u{1F1F8}' },
    { code: 'PT', name: 'Portugal', nameEl: 'Πορτογαλία', flag: '\u{1F1F5}\u{1F1F9}' },
    { code: 'NL', name: 'Netherlands', nameEl: 'Ολλανδία', flag: '\u{1F1F3}\u{1F1F1}' },
    { code: 'BE', name: 'Belgium', nameEl: 'Βέλγιο', flag: '\u{1F1E7}\u{1F1EA}' },
    { code: 'AT', name: 'Austria', nameEl: 'Αυστρία', flag: '\u{1F1E6}\u{1F1F9}' },
    { code: 'CH', name: 'Switzerland', nameEl: 'Ελβετία', flag: '\u{1F1E8}\u{1F1ED}' },
    { code: 'SE', name: 'Sweden', nameEl: 'Σουηδία', flag: '\u{1F1F8}\u{1F1EA}' },
    { code: 'NO', name: 'Norway', nameEl: 'Νορβηγία', flag: '\u{1F1F3}\u{1F1F4}' },
    { code: 'DK', name: 'Denmark', nameEl: 'Δανία', flag: '\u{1F1E9}\u{1F1F0}' },
    { code: 'FI', name: 'Finland', nameEl: 'Φινλανδία', flag: '\u{1F1EB}\u{1F1EE}' },
    { code: 'IE', name: 'Ireland', nameEl: 'Ιρλανδία', flag: '\u{1F1EE}\u{1F1EA}' },
    { code: 'PL', name: 'Poland', nameEl: 'Πολωνία', flag: '\u{1F1F5}\u{1F1F1}' },
    { code: 'RO', name: 'Romania', nameEl: 'Ρουμανία', flag: '\u{1F1F7}\u{1F1F4}' },
    { code: 'BG', name: 'Bulgaria', nameEl: 'Βουλγαρία', flag: '\u{1F1E7}\u{1F1EC}' },
    { code: 'HR', name: 'Croatia', nameEl: 'Κροατία', flag: '\u{1F1ED}\u{1F1F7}' },
    { code: 'RS', name: 'Serbia', nameEl: 'Σερβία', flag: '\u{1F1F7}\u{1F1F8}' },
    { code: 'TR', name: 'Turkey', nameEl: 'Τουρκία', flag: '\u{1F1F9}\u{1F1F7}' },
    { code: 'IN', name: 'India', nameEl: 'Ινδία', flag: '\u{1F1EE}\u{1F1F3}' },
    { code: 'JP', name: 'Japan', nameEl: 'Ιαπωνία', flag: '\u{1F1EF}\u{1F1F5}' },
    { code: 'BR', name: 'Brazil', nameEl: 'Βραζιλία', flag: '\u{1F1E7}\u{1F1F7}' },
    { code: 'MX', name: 'Mexico', nameEl: 'Μεξικό', flag: '\u{1F1F2}\u{1F1FD}' },
    { code: 'AR', name: 'Argentina', nameEl: 'Αργεντινή', flag: '\u{1F1E6}\u{1F1F7}' },
    { code: 'ZA', name: 'South Africa', nameEl: 'Νότια Αφρική', flag: '\u{1F1FF}\u{1F1E6}' },
];

/**
 * Find a country by its code.
 */
export function getCountryByCode(code: string): Country | undefined {
    return COUNTRIES.find(c => c.code === code);
}

/** The country's name in the app language (Greek or English). */
export function countryName(country: Country, language: string): string {
    return language.startsWith('el') ? country.nameEl : country.name;
}
