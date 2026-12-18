// /matches/<id>: full analysis of one match, filtered for the user's plan. Requires login.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAccess } from "@/lib/access";
import { getFixtureDetail } from "@/lib/predictions";
import { requireUser } from "@/lib/session";
import { Disclaimer } from "@/components/bits";
import { AppHeader, Frame } from "@/components/headers";
import { MatchView } from "@/components/match-view";

export async function generateMetadata(props: PageProps<"/matches/[id]">): Promise<Metadata> {
  // Title from the fixture's names only (no plan data), so it's safe to compute here.
  const { id } = await props.params;
  const user = await requireUser(`/matches/${id}`);
  const d = await getFixtureDetail(id, await getAccess(user.id));
  return { title: d ? `${d.home} v ${d.away}` : "Match" };
}

export default async function MatchPage(props: PageProps<"/matches/[id]">) {
  const { id } = await props.params;
  const user = await requireUser(`/matches/${id}`);
  const access = await getAccess(user.id);
  const detail = await getFixtureDetail(id, access);
  if (!detail) notFound();

  return (
    <Frame tabs>
      <AppHeader user={user} access={access} active="matches" />
      <main className="flex flex-col gap-5">
        <MatchView d={detail} />
        <Disclaimer />
      </main>
    </Frame>
  );
}
