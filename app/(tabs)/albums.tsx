import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Image,
  ActivityIndicator,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  Alert,
  Share,
  Pressable,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  Users,
  Images as ImagesIcon,
  Clock,
  ChevronRight,
  QrCode,
  PartyPopper,
  Check,
} from "lucide-react-native";
import { ScreenWrapper } from "../../components/ScreenWrapper";
import { EmptyState } from "../../components/EmptyState";
import { GlassSurface } from "../../components/GlassSurface";
import { eventsApi, type Event, type EventPhoto } from "../../services/api";
import { colors } from "../../constants/colors";
import { eventCover, VINTAGE_FILTER } from "../../constants/sampleImages";
import { t, LOCALE_TAG } from "../../i18n";
import { useWeddingEvent } from "../../hooks/useWeddingEvent";
import { usePlannerStore, parseISODate } from "../../zustand/planner";
import { useGuestsStore, guestStats } from "../../zustand/guests";
import { useSeatingStore, isTable } from "../../zustand/seating";
import { weddingNightEnd } from "../../utils/weddingEvent";
import { webJoinLink } from "../../constants/links";
import { EventSettingsSheet, type Panel } from "../../components/EventSettingsSheet";

// Home is split in two: what is happening now (a 9:16 hero carousel, one card
// per live event) and what already happened (compact rows, each with a strip of
// tilted photo prints). The size gap between the two is the hierarchy — a
// memory print is a fraction of an active card on purpose.

const SCREEN_PAD = 24; // ScreenWrapper's px-6, undone so carousels bleed edge to edge
// Wide enough that one card's deck cannot touch its neighbour's — the backing
// cards throw ~22px past the cover on each side.
const CARD_GAP = 46;
const CARD_ASPECT = 0.72; // width ÷ height of an active card
const PRINT_W = 76;
const PRINT_H = 100;
// The deck behind an active card. Each backing card is inset, then rotated —
// the inset eats part of the rotation's overhang, and what survives is the
// edge that shows past the cover. Front of the list sits furthest back.
const DECK = [
  { rotate: -9, inset: 7 },
  { rotate: 6, inset: 3 },
];

const formatDate = (dateStr: string | null): string => {
  if (!dateStr) return t("albums.noDate");
  // A 10-char string like "2026-04-12" is a date only; parse it locally so
  // it doesn't shift timezones.
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return parseISODate(dateStr).toLocaleDateString(LOCALE_TAG, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  return new Date(dateStr).toLocaleDateString(LOCALE_TAG, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

/** "1h 34m" / "3d" / "12m" — null once the window has closed. */
const timeLeft = (iso: string | null): string | null => {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${Math.max(mins, 1)}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return mins % 60 ? `${hours}h ${mins % 60}m` : `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
};

/** Revealed, or past its window — either way it belongs in Memories. */
const isPast = (e: Event): boolean => {
  if (e.is_revealed) return true;
  if (e.expires_at && new Date(e.expires_at).getTime() <= Date.now()) return true;
  return false;
};

const eventTime = (e: Event): number =>
  new Date(e.event_date ?? e.expires_at ?? e.created_at).getTime();

const revealLineFor = (event: Event): string => {
  if (event.reveal_time === "End of Event") return t("albums.wedding.revealEnd");
  if (event.reveal_time === "Instant") return t("albums.wedding.revealInstant");
  if (event.reveal_time === "Scheduled")
    return t("albums.wedding.revealScheduled", { date: formatDate(event.reveal_at) });
  return t("albums.wedding.revealEnd");
};

// A deck of photos stacked behind the active card — the event's own shots,
// showing only a sliver of corner past the cover. Decorative: not tappable,
// and an event with nothing uploaded still gets blank backing cards so the
// stack never pops in mid-scroll.
const CardDeck = ({
  eventId,
  width,
  height,
}: {
  eventId: number;
  width: number;
  height: number;
}) => {
  const { data } = useQuery({
    queryKey: ["event-photos", eventId],
    queryFn: () => eventsApi.photos(eventId),
    staleTime: 5 * 60 * 1000,
  });

  const photos = data?.photos ?? [];

  return (
    <>
      {DECK.map((layer, i) => {
        const photo: EventPhoto | undefined = photos[DECK.length - 1 - i];
        return (
          <View
            key={layer.rotate}
            pointerEvents="none"
            style={[
              styles.deckCard,
              {
                width: width - layer.inset * 2,
                height: height - layer.inset * 2,
                left: layer.inset,
                top: layer.inset,
                transform: [{ rotate: `${layer.rotate}deg` }],
              },
            ]}
          >
            {photo && (
              <Image
                source={{ uri: photo.thumbnail_url ?? photo.url }}
                style={[StyleSheet.absoluteFill, { filter: VINTAGE_FILTER } as any]}
                resizeMode="cover"
                fadeDuration={0}
              />
            )}
          </View>
        );
      })}
    </>
  );
};

// ─── Active: hero card over its deck ──────────────────────────────────
const ActiveCard = ({
  event,
  width,
  height,
  onPress,
}: {
  event: Event;
  width: number;
  height: number;
  onPress: () => void;
}) => {
  const left = timeLeft(event.expires_at);

  return (
    <View style={{ width, height }}>
      <CardDeck eventId={event.id} width={width} height={height} />
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={onPress}
        style={[styles.card, { width, height }]}
      >
        <Image
          source={{ uri: eventCover(event.cover_image_url) }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
        <LinearGradient
          colors={["rgba(20,12,8,0.02)", "rgba(20,12,8,0.74)"]}
          locations={[0.42, 1]}
          style={StyleSheet.absoluteFill}
        />

        {left && (
          <GlassSurface
            tint="dark"
            shape="capsule"
            cornerRadius={999}
            style={styles.cardPill}
          >
            <Clock size={12} color="#fff" strokeWidth={2.2} />
            <Text style={styles.cardPillText}>{left}</Text>
          </GlassSurface>
        )}

        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {event.name}
          </Text>
          {/* Icon + count only — no labels. */}
          <View style={styles.statRow}>
            <View style={styles.stat}>
              <Users size={13} color="rgba(255,255,255,0.9)" strokeWidth={2.2} />
              <Text style={styles.statText}>{event.participant_limit ?? "∞"}</Text>
            </View>
            <View style={styles.stat}>
              <ImagesIcon size={13} color="rgba(255,255,255,0.9)" strokeWidth={2.2} />
              <Text style={styles.statText}>{event.shot_limit ?? "∞"}</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
};

// ─── Memories: tilted print strip ───────────────────────────────────────────
const PhotoStrip = ({
  eventId,
  onPress,
}: {
  eventId: number;
  onPress: () => void;
}) => {
  const { data, isLoading } = useQuery({
    queryKey: ["event-photos", eventId],
    queryFn: () => eventsApi.photos(eventId),
    staleTime: 5 * 60 * 1000,
  });

  const photos: EventPhoto[] = (data?.photos ?? []).slice(0, 12);

  if (isLoading) {
    return (
      <View style={styles.stripRow}>
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={[
              styles.print,
              styles.printSkeleton,
              { transform: [{ rotate: `${i % 2 === 0 ? -4 : 4}deg` }] },
            ]}
          />
        ))}
      </View>
    );
  }

  if (photos.length === 0) {
    return <Text style={styles.stripEmpty}>{t("albums.noPhotos")}</Text>;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.stripRow}
    >
      {photos.map((photo, i) => (
        <TouchableOpacity
          key={photo.id}
          activeOpacity={0.85}
          onPress={onPress}
          style={[
            styles.print,
            { transform: [{ rotate: `${i % 2 === 0 ? -4.5 : 4.5}deg` }] },
          ]}
        >
          <Image
            source={{ uri: photo.thumbnail_url ?? photo.url }}
            style={[StyleSheet.absoluteFill, { filter: VINTAGE_FILTER } as any]}
            resizeMode="cover"
            fadeDuration={0}
          />
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

const MemoryRow = ({
  event,
  onPress,
}: {
  event: Event;
  onPress: () => void;
}) => (
  <View style={styles.memory}>
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      style={styles.memoryHead}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.memoryTitle} numberOfLines={1}>
          {event.name}
        </Text>
        <Text style={styles.memoryDate}>
          {formatDate(event.event_date ?? event.expires_at)}
        </Text>
      </View>
      <ChevronRight size={18} color={colors.textTertiary} />
    </TouchableOpacity>
    <PhotoStrip eventId={event.id} onPress={onPress} />
  </View>
);

// ─── Wedding hero card ─────────────────────────────────────────────────────
const WeddingCard = ({
  wedding,
  uploadCount,
  planned,
  width,
  height,
  onOpen,
  onQr,
}: {
  wedding: Event;
  uploadCount: number;
  planned: number | null;
  width: number;
  height: number;
  onOpen: () => void;
  onQr: () => void;
}) => {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const eventDay = wedding.event_date?.slice(0, 10) ?? "";
  const isLive = !wedding.is_revealed && eventDay > "" && eventDay <= todayStr && !isPast(wedding);

  let statusText: string;
  if (wedding.is_revealed) statusText = t("albums.wedding.revealed");
  else if (isLive) statusText = t("albums.wedding.live");
  else statusText = t("albums.wedding.opens", { date: formatDate(wedding.event_date) });

  const guestStat =
    wedding.participant_limit == null
      ? t("albums.wedding.unlimited")
      : planned != null
        ? t("albums.wedding.guestsOf", { limit: wedding.participant_limit, planned })
        : String(wedding.participant_limit);

  const stats = [
    { value: guestStat, label: t("albums.wedding.statGuests") },
    {
      value: wedding.shot_limit == null ? "∞" : String(wedding.shot_limit),
      label: t("albums.wedding.statShots"),
    },
    { value: String(uploadCount ?? 0), label: t("albums.wedding.statPhotos") },
  ];

  return (
    <View style={{ width }}>
      <Pressable
        onPress={onOpen}
        style={({ pressed }) => [
          styles.heroCard,
          { width, height },
          pressed && { opacity: 0.95 },
        ]}
      >
        <Image
          source={{ uri: eventCover(wedding.cover_image_url) }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
        <LinearGradient
          colors={["transparent", "rgba(20,12,10,0.78)"]}
          locations={[0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroPill}>
          {isLive && <View style={styles.liveDot} />}
          <Text style={styles.heroPillText}>{statusText}</Text>
        </View>
        <View style={styles.heroBottom}>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {wedding.name}
          </Text>
          <Text style={styles.heroReveal}>{revealLineFor(wedding)}</Text>
          <View style={styles.heroStats}>
            {stats.map((s, i) => (
              <View key={i} style={styles.heroStat}>
                <Text style={styles.heroStatValue}>{s.value}</Text>
                <Text style={styles.heroStatLabel}>{s.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </Pressable>
      <View style={styles.heroButtons}>
        <Pressable
          onPress={onQr}
          style={({ pressed }) => [styles.heroPrimary, pressed && styles.heroPressed]}
        >
          <Text style={styles.heroPrimaryText}>{t("albums.wedding.shareQr")}</Text>
        </Pressable>
        <Pressable
          onPress={onOpen}
          style={({ pressed }) => [styles.heroSecondary, pressed && styles.heroPressed]}
        >
          <Text style={styles.heroSecondaryText}>{t("albums.wedding.open")}</Text>
        </Pressable>
      </View>
    </View>
  );
};

// ─── Prepare a câmera checklist ───────────────────────────────────────────
type CameraPrepProps = {
  wedding: Event;
  uploadCount: number;
  planned: number | null;
  dateOk: boolean;
  weddingDate: string | null;
  flags: { link?: boolean; qr?: boolean };
  setFlags: React.Dispatch<React.SetStateAction<{ link?: boolean; qr?: boolean }>>;
  tables: number;
  onOpenSettings: (panel: Panel) => void;
  onOpenQr: () => void;
};

const CameraPrep = ({
  wedding,
  uploadCount,
  planned,
  dateOk,
  weddingDate,
  flags,
  setFlags,
  tables,
  onOpenSettings,
  onOpenQr,
}: CameraPrepProps) => {
  const queryClient = useQueryClient();
  const [busyDate, setBusyDate] = useState(false);

  const filterDone = !!wedding.filter;
  const revealDone = !!wedding.reveal_time && wedding.reveal_time !== "Instant";
  const guestsDone =
    wedding.participant_limit === null ||
    (planned != null && wedding.participant_limit >= planned);
  const linkDone = !!flags.link;
  const qrDone = !!flags.qr;

  const toggleFlag = (key: "link" | "qr") => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
    Haptics.selectionAsync().catch(() => {});
  };

  const fixDate = async () => {
    if (!weddingDate) return;
    setBusyDate(true);
    try {
      const end = weddingNightEnd();
      await eventsApi.update(wedding.id, {
        event_date: weddingDate,
        expires_at: end?.toISOString(),
        reveal_time: "End of Event",
        ...(wedding.is_revealed && (uploadCount ?? 0) === 0 ? { is_revealed: false } : {}),
      });
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      await queryClient.invalidateQueries({ queryKey: ["event", wedding.id] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      Alert.alert(t("albums.wedding.fixFailed"));
    } finally {
      setBusyDate(false);
    }
  };

  const shareLink = async () => {
    try {
      const result = await Share.share({
        message: t("albums.wedding.shareMessage", {
          link: webJoinLink(wedding.qr_code_token),
        }),
      });
      if (result.action === Share.sharedAction) {
        setFlags((prev) => ({ ...prev, link: true }));
        Haptics.selectionAsync().catch(() => {});
      }
    } catch {
      // User dismissed the share sheet, not an error worth surfacing.
    }
  };

  const shareQr = () => {
    setFlags((prev) => ({ ...prev, qr: true }));
    Haptics.selectionAsync().catch(() => {});
    onOpenQr();
  };

  const rows: {
    key: string;
    title: string;
    sub?: string;
    done: boolean;
    danger?: boolean;
    onPress?: () => void;
    busy?: boolean;
    localKey?: "link" | "qr";
  }[] = [];

  if (weddingDate) {
    rows.push({
      key: "date",
      title: t("albums.wedding.prepDate"),
      sub: dateOk
        ? undefined
        : t("albums.wedding.prepDateSub", {
            album: formatDate(wedding.event_date),
            wedding: formatDate(weddingDate),
          }),
      done: dateOk,
      danger: !dateOk,
      onPress: dateOk ? undefined : fixDate,
      busy: busyDate,
    });
  }

  rows.push({
    key: "filter",
    title: t("albums.wedding.prepFilter"),
    done: filterDone,
    onPress: () => onOpenSettings("filter"),
  });
  rows.push({
    key: "reveal",
    title: t("albums.wedding.prepReveal"),
    sub: revealLineFor(wedding),
    done: revealDone,
    onPress: () => onOpenSettings("reveal"),
  });
  rows.push({
    key: "guests",
    title: t("albums.wedding.prepGuests"),
    sub: planned
      ? t("albums.wedding.prepGuestsSub", {
          limit: wedding.participant_limit ?? "∞",
          planned,
        })
      : t("albums.wedding.prepGuestsSubNoPlan", {
          limit: wedding.participant_limit ?? "∞",
        }),
    done: guestsDone,
    onPress: () => onOpenSettings("guests"),
  });
  rows.push({
    key: "link",
    title: t("albums.wedding.prepLink"),
    sub: t("albums.wedding.prepLinkSub"),
    done: linkDone,
    onPress: shareLink,
    localKey: "link",
  });
  rows.push({
    key: "qr",
    title: t("albums.wedding.prepQr"),
    sub: tables > 0 ? t("albums.wedding.prepQrSub", { count: tables }) : undefined,
    done: qrDone,
    onPress: shareQr,
    localKey: "qr",
  });

  const doneCount = rows.filter((r) => r.done).length;

  return (
    <View style={styles.checkCard}>
      <View style={styles.checkHeader}>
        <Text style={styles.checkHeaderTitle}>{t("albums.wedding.prepTitle")}</Text>
        <Text style={styles.checkHeaderCount}>
          {`${doneCount}/${rows.length}`}
        </Text>
      </View>
      {rows.map((row, index) => (
        <Pressable
          key={row.key}
          onPress={row.onPress}
          disabled={!row.onPress}
          style={({ pressed }) => [
            styles.checkRow,
            index < rows.length - 1 && styles.checkRowDivider,
            pressed && row.onPress ? styles.checkRowPressed : null,
          ]}
        >
          <Pressable
            onPress={() => {
              if (row.localKey && row.done) toggleFlag(row.localKey);
            }}
            onLongPress={() => {
              if (row.localKey) toggleFlag(row.localKey);
            }}
            hitSlop={8}
            style={[
              styles.checkCircle,
              row.done ? styles.checkCircleDone : styles.checkCircleEmpty,
            ]}
          >
            {row.done && <Check size={14} color={colors.white} strokeWidth={3} />}
          </Pressable>
          <View style={styles.checkRowBody}>
            <Text
              style={[
                styles.checkRowTitle,
                row.done && styles.checkRowTitleDone,
                row.danger && !row.done ? { color: colors.error } : null,
              ]}
            >
              {row.title}
            </Text>
            {row.sub ? (
              <Text
                style={[
                  styles.checkRowSub,
                  row.danger && !row.done ? { color: colors.error } : null,
                ]}
              >
                {row.sub}
              </Text>
            ) : null}
          </View>
          {row.busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : !row.done ? (
            <ChevronRight size={18} color={colors.textTertiary} />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
};

export default function EventsScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const queryClient = useQueryClient();
  const weddingDate = usePlannerStore((s) => s.weddingDate);
  const guestEstimate = usePlannerStore((s) => s.guestEstimate);
  const guests = useGuestsStore((s) => s.guests);
  const seatingItems = useSeatingStore((s) => s.items);

  const { data: events, isLoading } = useQuery({
    queryKey: ["events"],
    queryFn: eventsApi.index,
  });
  // The wedding album is made for the couple on the first empty list.
  const weddingEvent = useWeddingEvent(events);

  const list = events ?? [];
  const wedding = list.length
    ? [...list].sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      )[0]
    : undefined;
  const others = list.filter((e) => e.id !== wedding?.id);

  const { data: weddingDetail } = useQuery({
    queryKey: wedding ? ["event", wedding.id] : ["event", "none"],
    queryFn: () => eventsApi.show(wedding!.id),
    enabled: !!wedding,
  });
  const uploadCount = weddingDetail?.uploadCount ?? 0;

  const invited = useMemo(() => guestStats(guests).invited, [guests]);
  const planned = guestEstimate ?? (invited > 0 ? invited : null);

  const tables = useMemo(
    () => seatingItems.filter((item) => isTable(item.kind) && item.kind !== "couple").length,
    [seatingItems],
  );

  const dateOk = wedding && weddingDate ? wedding.event_date?.slice(0, 10) === weddingDate : false;

  const nightEnd = weddingNightEnd();
  const nightOk = nightEnd == null || nightEnd.getTime() > Date.now();
  const showChecklist = wedding && (!dateOk || (!wedding.is_revealed && nightOk));

  const [flags, setFlags] = useState<{ link?: boolean; qr?: boolean }>({});
  const flagsKey = wedding ? `everly:camera-prep:${wedding.id}` : null;
  // Which key the flags in state belong to: nothing is saved until it loaded,
  // or the empty initial state would overwrite what was stored.
  const loadedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!flagsKey) return;
    loadedKey.current = null;
    AsyncStorage.getItem(flagsKey)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          setFlags(parsed ?? {});
        } else {
          setFlags({});
        }
      })
      .catch(() => setFlags({}))
      .finally(() => {
        loadedKey.current = flagsKey;
      });
  }, [flagsKey]);

  useEffect(() => {
    if (flagsKey && loadedKey.current === flagsKey) {
      AsyncStorage.setItem(flagsKey, JSON.stringify(flags)).catch(() => {});
    }
  }, [flagsKey, flags]);

  const [panel, setPanel] = useState<Panel | null>(null);

  const openEvent = (id: number) => router.push(`/event/${id}`);
  const openQr = (event: Event) =>
    router.push(
      `/qr?token=${encodeURIComponent(event.qr_code_token)}&name=${encodeURIComponent(event.name)}`,
    );

  const weddingDateObj = weddingDate ? parseISODate(weddingDate) : null;
  weddingDateObj?.setHours(0, 0, 0, 0);
  const daysToGo =
    weddingDateObj && weddingDateObj.getTime() > Date.now()
      ? Math.ceil((weddingDateObj.getTime() - Date.now()) / 86400000)
      : 0;
  const showDays = daysToGo > 0;

  const heroW = width - SCREEN_PAD * 2;
  // Other albums keep the old carousel cards.
  const cardH = Math.min((width - SCREEN_PAD * 2 - 56) / CARD_ASPECT, height * 0.5);
  const cardW = Math.round(cardH * CARD_ASPECT);
  const heroH = Math.round(heroW * 0.78);

  const activeOthers = others
    .filter((e) => !isPast(e))
    .sort((a, b) => eventTime(a) - eventTime(b));
  const pastOthers = others
    .filter(isPast)
    .sort((a, b) => eventTime(b) - eventTime(a));

  return (
    <ScreenWrapper>
      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 120 }}
        >
          {/* Wordmark + scan QR */}
          <View style={styles.topRow}>
            <Text style={styles.wordmark}>
              ever<Text style={{ color: colors.accent }}>ly</Text>
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push("/scan")}
              style={styles.scanBtn}
            >
              <QrCode size={20} color={colors.textPrimary} strokeWidth={2} />
            </TouchableOpacity>
          </View>

          {wedding && (
            <>
              <View style={{ marginTop: 18, marginBottom: 22 }}>
                <Text style={styles.headerTitle}>{t("albums.wedding.title")}</Text>
                {showDays && (
                  <Text style={styles.headerSubtitle}>
                    {t("albums.wedding.daysToGo", { count: daysToGo })}
                  </Text>
                )}
              </View>

              <WeddingCard
                wedding={wedding}
                uploadCount={uploadCount}
                planned={planned}
                width={heroW}
                height={heroH}
                onOpen={() => openEvent(wedding.id)}
                onQr={() => openQr(wedding)}
              />

              {showChecklist && (
                <CameraPrep
                  wedding={wedding}
                  uploadCount={uploadCount}
                  planned={planned}
                  dateOk={dateOk}
                  weddingDate={weddingDate}
                  flags={flags}
                  setFlags={setFlags}
                  tables={tables}
                  onOpenSettings={setPanel}
                  onOpenQr={() => openQr(wedding)}
                />
              )}
            </>
          )}

          {list.length === 0 &&
            (weddingEvent.status === "failed" || weddingEvent.status === "deleted" ? (
              <EmptyState
                icon={PartyPopper}
                title={t(`albums.weddingAlbum.${weddingEvent.status}Title`)}
                subtitle={t(`albums.weddingAlbum.${weddingEvent.status}Subtitle`)}
                actionLabel={t(`albums.weddingAlbum.${weddingEvent.status}Action`)}
                onAction={weddingEvent.create}
              />
            ) : (
              <View style={styles.preparing}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.preparingText}>
                  {t("albums.weddingAlbum.preparing")}
                </Text>
              </View>
            ))}

          {/* ── Other albums: active carousel + memories ── */}
          {activeOthers.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>{t("albums.wedding.otherAlbums")}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={cardW + CARD_GAP}
                decelerationRate="fast"
                snapToAlignment="start"
                style={styles.bleed}
                contentContainerStyle={styles.carousel}
              >
                {activeOthers.map((event) => (
                  <ActiveCard
                    key={event.id}
                    event={event}
                    width={cardW}
                    height={cardH}
                    onPress={() => openEvent(event.id)}
                  />
                ))}
              </ScrollView>
            </>
          )}

          {pastOthers.length > 0 && (
            <>
              {activeOthers.length > 0 && <View style={styles.divider} />}
              <Text style={styles.sectionLabel}>{t("albums.memories")}</Text>
              {pastOthers.map((event) => (
                <MemoryRow
                  key={event.id}
                  event={event}
                  onPress={() => openEvent(event.id)}
                />
              ))}
            </>
          )}
        </ScrollView>
      )}

      {wedding && panel && (
        <EventSettingsSheet
          visible
          event={wedding}
          initialPanel={panel}
          onClose={() => setPanel(null)}
          onDeleted={() => setPanel(null)}
        />
      )}
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  preparing: {
    alignItems: "center",
    paddingVertical: 40,
    gap: 14,
  },
  preparingText: {
    fontFamily: "Lexend-Regular",
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: "center",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  wordmark: {
    fontFamily: "Script",
    fontSize: 48,
    lineHeight: 60,
    color: colors.textPrimary,
  },
  scanBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },

  sectionLabel: {
    fontFamily: "Inter-SemiBold",
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: colors.textTertiary,
    marginBottom: 14,
  },

  // Carousels run edge to edge; ScreenWrapper's padding is repaid as content inset.
  bleed: { marginHorizontal: -SCREEN_PAD },
  carousel: {
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 26,
    gap: CARD_GAP,
  },

  card: {
    borderRadius: 28,
    overflow: "hidden",
    backgroundColor: colors.surface2,
    shadowColor: "#3A2E33",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 8,
  },
  cardPill: {
    position: "absolute",
    top: 14,
    right: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cardPillText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 11.5,
    color: "#fff",
  },
  cardBody: {
    position: "absolute",
    left: 18,
    right: 18,
    bottom: 18,
  },
  cardTitle: {
    fontFamily: "NewKansas-Medium",
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.3,
    color: "#fff",
  },
  statRow: {
    flexDirection: "row",
    gap: 16,
    marginTop: 10,
  },
  stat: { flexDirection: "row", alignItems: "center", gap: 5 },
  statText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 12.5,
    color: "rgba(255,255,255,0.9)",
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginBottom: 26,
  },

  memory: { marginBottom: 22 },
  memoryHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  memoryTitle: {
    fontFamily: "NewKansas-Medium",
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.2,
    color: colors.textPrimary,
  },
  memoryDate: {
    fontFamily: "Lexend-Regular",
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: 2,
  },
  stripRow: {
    flexDirection: "row",
    gap: 10,
    paddingTop: 14,
    paddingBottom: 6,
    paddingHorizontal: 2,
  },
  print: {
    width: PRINT_W,
    height: PRINT_H,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: colors.surface2,
    borderWidth: 2,
    borderColor: colors.white,
    shadowColor: "#3A2E33",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
  },
  printSkeleton: { borderColor: colors.border },
  deckCard: {
    position: "absolute",
    borderRadius: 26,
    overflow: "hidden",
    backgroundColor: colors.surface2,
    borderWidth: 2,
    borderColor: colors.white,
    shadowColor: "#3A2E33",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 3,
  },
  stripEmpty: {
    fontFamily: "Lexend-Regular",
    fontSize: 13,
    color: colors.textTertiary,
    marginTop: 12,
  },

  // ─── Wedding redesign ───────────────────────────────────────────────────
  headerTitle: {
    fontFamily: "NewKansas-Medium",
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
    color: colors.textPrimary,
  },
  headerSubtitle: {
    fontFamily: "Lexend-Regular",
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginTop: 6,
  },
  heroCard: {
    borderRadius: 28,
    overflow: "hidden",
    backgroundColor: colors.surface2,
    shadowColor: "#3A2E33",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 8,
  },
  heroPill: {
    position: "absolute",
    top: 14,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(20,12,10,0.35)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  heroPillText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 11.5,
    color: "#fff",
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  heroBottom: {
    position: "absolute",
    left: 18,
    right: 18,
    bottom: 18,
  },
  heroTitle: {
    fontFamily: "NewKansas-Medium",
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.3,
    color: "#fff",
  },
  heroReveal: {
    fontFamily: "Lexend-Regular",
    fontSize: 13,
    lineHeight: 18,
    color: "rgba(255,255,255,0.8)",
    marginTop: 6,
  },
  heroStats: {
    flexDirection: "row",
    gap: 16,
    marginTop: 14,
  },
  heroStat: { flex: 1 },
  heroStatValue: {
    fontFamily: "Inter-SemiBold",
    fontSize: 18,
    lineHeight: 24,
    color: "#fff",
  },
  heroStatLabel: {
    fontFamily: "Lexend-Regular",
    fontSize: 11,
    lineHeight: 16,
    color: "rgba(255,255,255,0.7)",
    marginTop: 2,
  },
  heroButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  heroPrimary: {
    flex: 1,
    height: 48,
    borderRadius: 999,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  heroPrimaryText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 15,
    color: colors.textPrimary,
  },
  heroSecondary: {
    flex: 1,
    height: 48,
    borderRadius: 999,
    backgroundColor: colors.backgroundSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  heroSecondaryText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 15,
    color: colors.textPrimary,
  },
  heroPressed: {
    opacity: 0.7,
  },

  checkCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 18,
    marginTop: 28,
  },
  checkHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  checkHeaderTitle: {
    fontFamily: "NewKansas-Medium",
    fontSize: 20,
    lineHeight: 26,
    color: colors.textPrimary,
  },
  checkHeaderCount: {
    fontFamily: "Inter-Medium",
    fontSize: 13,
    color: colors.textSecondary,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    gap: 12,
    paddingVertical: 10,
  },
  checkRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  checkRowPressed: {
    opacity: 0.7,
  },
  checkRowBody: { flex: 1 },
  checkRowTitle: {
    fontFamily: "Lexend-Medium",
    fontSize: 15,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  checkRowTitleDone: {
    color: colors.textSecondary,
    textDecorationLine: "line-through",
  },
  checkRowSub: {
    fontFamily: "Lexend-Regular",
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: 2,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircleDone: {
    backgroundColor: colors.accent,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  checkCircleEmpty: {
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: "transparent",
  },
});
