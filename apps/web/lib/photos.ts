/** Where each photograph comes from. The licence asks for this to be shown, so keep it complete. */
export interface Photo {
  src: string;
  width: number;
  height: number;
  alt: string;
  author: string;
  title: string;
  source: string;
}

const commons = (title: string) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(title.replaceAll(" ", "_"))}`;

const anjola = (index: number) =>
  `Traditional Marriage Rites Images From Anjola & Dr Nengi Sim ${index}.jpg`;

const photo = (
  name: string,
  width: number,
  height: number,
  author: string,
  title: string,
  alt: string,
): Photo => ({
  src: `/photos/${name}.webp`,
  width,
  height,
  alt,
  author,
  title,
  source: commons(title),
});

export const LICENCE = {
  name: "CC BY-SA 4.0",
  url: "https://creativecommons.org/licenses/by-sa/4.0/",
} as const;

export const photos = {
  dancer: photo(
    "dancer",
    1100,
    1469,
    "MediaMOF",
    "Traditional Marriage Ceremony Moment in Nigeria 34.jpg",
    "A groom in a wine-red agbada throws both arms up as he dances",
  ),
  family: photo(
    "family",
    1600,
    1068,
    "Dappasolomon001",
    anjola(58),
    "A bride in a red headtie laughs between two older relatives dressed for the ceremony",
  ),
  drummer: photo(
    "drummer",
    1100,
    1685,
    "Omoeko Media",
    "A professional drummer in Ibadan.jpg",
    "An elderly drummer in patterned blue and orange cloth plays a talking drum",
  ),
  groom: photo(
    "groom",
    1000,
    1113,
    "Dappasolomon001",
    anjola(99),
    "A groom in a top hat laughs with his guests",
  ),
  arrival: photo(
    "arrival",
    1920,
    1282,
    "Dappasolomon001",
    anjola(116),
    "A bride dances in, surrounded by friends in bright headties",
  ),
  dance: photo(
    "dance",
    1920,
    1282,
    "Dappasolomon001",
    anjola(97),
    "A bride dances with white handkerchiefs while her elders look on",
  ),
  mc: photo(
    "mc",
    1500,
    1222,
    "Dappasolomon001",
    anjola(84),
    "A woman in a tall headtie and coral beads speaks into a microphone",
  ),
  sofa: photo(
    "sofa",
    1500,
    1113,
    "Dappasolomon001",
    anjola(18),
    "A man in a wine-red cap and robe sits on a sofa, looking at his phone",
  ),
} satisfies Record<string, Photo>;
