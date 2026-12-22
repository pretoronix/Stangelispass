type Round = {
  created_at: string;
  event?: { name?: string | null } | null;
  event_name?: string | null;
};

const roundName = (round: Round) =>
  round.event?.name || round.event_name || "Round";

/** Local calendar year, as on the card; NaN for an unreadable date. */
const roundYear = (round: Round) => new Date(round.created_at).getFullYear();

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export const getRoundYears = (rounds: Round[]): number[] =>
  [...new Set(rounds.map(roundYear))]
    .filter((year) => !Number.isNaN(year))
    .sort((a, b) => b - a);

export const filterRounds = <T extends Round>(
  rounds: T[],
  { query, year }: { query: string; year: number | null },
): T[] => {
  const wanted = normalize(query);
  return rounds.filter(
    (round) =>
      (year === null || roundYear(round) === year) &&
      normalize(roundName(round)).includes(wanted),
  );
};
