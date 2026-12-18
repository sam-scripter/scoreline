// /matches: the dashboard: featured carousel, then every fixture this week. Requires login.
import type { Metadata } from "next";
import { getAccess } from "@/lib/access";
import { listFixtures } from "@/lib/predictions";
import { requireUser } from "@/lib/session";
import { Disclaimer } from "@/components/bits";
import { FeaturedCarousel } from "@/components/featured-carousel";
import { FixtureList } from "@/components/fixture-list";
import { AppHeader, Frame } from "@/components/headers";

export const metadata: Metadata = { title: "Matches" };

export default async function MatchesPage(props: PageProps<"/matches">) {
  const user = await requireUser("/matches");
  const access = await getAccess(user.id);
  const { league } = await props.searchParams;
  const current = typeof league === "string" && league ? league : undefined;
  const { fixtures, featured, leagues } = await listFixtures(access, current);

  return (
    <Frame tabs>
      <AppHeader user={user} access={access} active="matches" />
      <main className="flex flex-col gap-5">
        <h1 className="sr-only">Matches</h1>
        <FeaturedCarousel slides={featured} />
        <FixtureList fixtures={fixtures} leagues={leagues} current={current} />
        <Disclaimer />
      </main>
    </Frame>
  );
}
