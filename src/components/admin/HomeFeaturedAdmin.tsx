import type { ReactNode } from "react";
import {
  type HomeFeaturedAdmin,
  type HomeFeaturedCandidate,
  type HomeFeaturedMove,
  type HomeFeaturedNotice,
  homeFeaturedLimit,
  homeFeaturedNotices,
  homeFeaturedPath,
  homeFeaturedQueryMax,
} from "../../lib/home-featured";
import { phArrowUp } from "../ph-icons";
import { PanelItem, PanelList, PanelSection, Ph, panel } from "../ui/Panel";
import { AdminScreen, AdminUnavailable } from "./AdminScreen";
import styles from "./content-admin.module.css";

type Action = (form: FormData) => Promise<void>;

const place = (item: { category: string | null; city: string | null }) =>
  [item.category || "Bez kategorije", item.city].filter(Boolean).join(" · ");

/** One press on a business; its form carries which one and who saw the page. */
function Press({
  action,
  operatorId,
  businessId,
  direction,
  children,
}: {
  action: Action;
  operatorId: string;
  businessId: string;
  direction?: HomeFeaturedMove;
  children: ReactNode;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="operator" value={operatorId} />
      <input type="hidden" name="business" value={businessId} />
      {direction && <input type="hidden" name="direction" value={direction} />}
      {children}
    </form>
  );
}

/**
 * "Istaknuto na početnoj": the administration alone chooses up to three businesses for the
 * home's featured block. No package or paid promotion puts one here, and being chosen grants
 * no mark and says nothing about verification.
 */
export function HomeFeaturedAdminScreen({
  data,
  query,
  found,
  notice,
  add,
  move,
  remove,
}: {
  data: { operatorId: string; featured: HomeFeaturedAdmin[] } | null;
  /** The search as typed, and what it found (null when nothing was searched). */
  query: string;
  found: HomeFeaturedCandidate[] | null;
  notice: HomeFeaturedNotice | null;
  add: Action;
  move: Action;
  remove: Action;
}) {
  if (!data) return <AdminUnavailable />;
  const { operatorId, featured } = data;
  const said = notice && homeFeaturedNotices[notice];
  return (
    <AdminScreen design="home-featured-admin">
      <p className={panel.lead}>
        Istaknute djelatnosti bira samo administracija, najviše tri. Ne naplaćuje se, ne dolazi s
        članarinom i nije oznaka provjere.
      </p>
      {said && (
        <p className={said.bad ? panel.error : panel.done} role={said.bad ? "alert" : "status"}>
          {said.text}
        </p>
      )}
      <div className={panel.halves}>
        <div>
          <PanelSection title="Na početnoj" count={featured.length}>
            <PanelList>
              {featured.map((item, index) => (
                <PanelItem
                  key={item.businessId}
                  title={
                    <>
                      {index + 1}. <bdi>{item.title}</bdi>
                    </>
                  }
                  sub={
                    <>
                      {!item.public && (
                        <>
                          <span className={panel.tone} data-tone="warn">
                            Nije javna
                          </span>
                          {" · "}
                        </>
                      )}
                      <bdi>{place(item)}</bdi>
                    </>
                  }
                  end={
                    <span className={panel.acts}>
                      <Press
                        action={move}
                        operatorId={operatorId}
                        businessId={item.businessId}
                        direction="up"
                      >
                        <button
                          type="submit"
                          className={panel.round}
                          disabled={index === 0}
                          aria-label={`Pomjeri gore: ${item.title}`}
                        >
                          <Ph icon={phArrowUp} size={20} />
                        </button>
                      </Press>
                      <Press
                        action={move}
                        operatorId={operatorId}
                        businessId={item.businessId}
                        direction="down"
                      >
                        <button
                          type="submit"
                          className={panel.round}
                          disabled={index === featured.length - 1}
                          aria-label={`Pomjeri dolje: ${item.title}`}
                        >
                          <Ph icon={phArrowUp} size={20} className={panel.down} />
                        </button>
                      </Press>
                      <Press action={remove} operatorId={operatorId} businessId={item.businessId}>
                        <button
                          type="submit"
                          className={panel.danger}
                          aria-label={`Ukloni s početne: ${item.title}`}
                        >
                          Ukloni
                        </button>
                      </Press>
                    </span>
                  }
                />
              ))}
              {featured.length === 0 && (
                <p className={panel.empty}>Nijedna djelatnost nije istaknuta.</p>
              )}
            </PanelList>
          </PanelSection>
        </div>
        <div>
          {featured.length >= homeFeaturedLimit ? (
            <p className={panel.note}>Na početnoj mogu stajati najviše tri djelatnosti.</p>
          ) : (
            <>
              <section className={panel.card} aria-label="Dodaj djelatnost">
                <h2 className={panel.cardTitle}>Dodaj djelatnost</h2>
                <form action={homeFeaturedPath} method="get" className={styles.actions}>
                  <label className={panel.field}>
                    <span>Naziv objavljene djelatnosti</span>
                    <input
                      className={panel.input}
                      name="trazi"
                      type="search"
                      dir="auto"
                      required
                      minLength={2}
                      maxLength={homeFeaturedQueryMax}
                      defaultValue={query}
                    />
                  </label>
                  <button type="submit" className={panel.quiet}>
                    Traži
                  </button>
                </form>
                <form action={add} className={styles.actions}>
                  <input type="hidden" name="operator" value={operatorId} />
                  <label className={panel.field}>
                    <span>Ili link njenog profila</span>
                    <input className={panel.input} name="business" dir="ltr" required />
                  </label>
                  <button type="submit" className={panel.quiet}>
                    Dodaj
                  </button>
                </form>
              </section>
              {found && (
                <PanelSection title="Rezultati pretrage" count={found.length}>
                  <PanelList>
                    {found.map((item) => (
                      <PanelItem
                        key={item.businessId}
                        title={<bdi>{item.title}</bdi>}
                        sub={<bdi>{place(item)}</bdi>}
                        end={
                          <Press action={add} operatorId={operatorId} businessId={item.businessId}>
                            <button
                              type="submit"
                              className={`${panel.main} ${panel.small}`}
                              aria-label={`Dodaj: ${item.title}`}
                            >
                              Dodaj
                            </button>
                          </Press>
                        }
                      />
                    ))}
                    {found.length === 0 && (
                      <p className={panel.empty}>Nema objavljenih djelatnosti za tu pretragu.</p>
                    )}
                  </PanelList>
                </PanelSection>
              )}
            </>
          )}
        </div>
      </div>
    </AdminScreen>
  );
}
