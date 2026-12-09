// Seating chart: draw the reception room to scale, place tables and the rest
// of the furniture, and sit the guest list at the tables. Exports a PDF for the
// venue. Premium screen (see constants/premium.ts).
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  Check,
  ChevronLeft,
  Copy,
  Download,
  Ellipsis,
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';

import { BackButton } from '../../components/BackButton';
import { GlassSurface } from '../../components/GlassSurface';
import { PremiumOnly } from '../../components/paywall/PremiumOnly';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { t } from '../../i18n';
import { guestStats, useGuestsStore, type Guest } from '../../zustand/guests';
import { usePlannerStore } from '../../zustand/planner';
import {
  autoAssign,
  autoLayout,
  chairPositions,
  CHAIR_SIZE,
  footprint,
  headsOf,
  isTable,
  makeItem,
  MAX_SEATS,
  MIN_SEATS,
  seatedHeads,
  tableNumbers,
  useSeatingStore,
  type ItemKind,
  type Room,
  type SeatingItem,
} from '../../zustand/seating';
import { itemTitle, KIND_LABEL } from '../../utils/seatingLabels';
import { printSeating, shareSeatingPdf } from '../../utils/seatingExport';
import { clearTestGuests, seedTestGuests } from '../../utils/devSeatingSeed';

const PALETTE: ItemKind[] = [
  'round',
  'rect',
  'couple',
  'dance',
  'stage',
  'dj',
  'bar',
  'buffet',
  'cake',
  'sweets',
  'lounge',
  'photo',
  'kids',
  'entrance',
];

const ROOM_PRESETS: Room[] = [
  { width: 10, length: 12 },
  { width: 15, length: 20 },
  { width: 20, length: 30 },
];

// Map ink: Tailwind zinc instead of the app's near-black, so the plan reads
// as a light drawing under the furniture, not heavy outlines.
const ZINC = { 400: '#A1A1AA', 500: '#71717A', 600: '#52525B' } as const;

const MIN_ROOM = 4;
const MAX_ROOM = 80;
const SNAP = 0.1;

const clamp = (v: number, lo: number, hi: number) => {
  'worklet';
  return Math.min(Math.max(v, lo), hi);
};

const fmtM = (n: number) => `${Math.round(n * 10) / 10} m`;

function useCoupleTitle() {
  const partnerA = usePlannerStore((s) => s.partnerA);
  const partnerB = usePlannerStore((s) => s.partnerB);
  return partnerA && partnerB ? `${partnerA} & ${partnerB}` : t('guests.us');
}

// ── Screen ─────────────────────────────────────────────────────────────────

function SeatingScreen() {
  const room = useSeatingStore((s) => s.room);
  // A tab of the bottom bar, but the bar hides here (app/(tabs)/_layout.tsx):
  // the map takes the whole screen and has its own back button.
  return room ? <Editor room={room} /> : <RoomSetup />;
}

// ── Room setup (first visit) ───────────────────────────────────────────────

function RoomSetup() {
  const insets = useSafeAreaInsets();
  const guests = useGuestsStore((s) => s.guests);
  const groups = useGuestsStore((s) => s.groups);
  const guestEstimate = usePlannerStore((s) => s.guestEstimate);
  const [width, setWidth] = useState('15');
  const [length, setLength] = useState('20');

  const heads = guests.length ? guestStats(guests).invited : (guestEstimate ?? 0);
  // Nothing to go on yet: lay out for 80, the user trims from there.
  const layoutHeads = heads > 0 ? heads : 80;
  const coupleHeads = guests.filter((g) => g.coupleSlot).reduce((n, g) => n + headsOf(g), 0);
  const tablesNeeded = Math.ceil(Math.max(heads - coupleHeads, 0) / (heads > 160 ? 10 : 8));

  const parsed = parseRoom(width, length);

  const start = (withLayout: boolean) => {
    if (!parsed) {
      Alert.alert(t('seating.setup.invalidTitle'), t('seating.setup.invalidBody', { min: MIN_ROOM, max: MAX_ROOM }));
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const store = useSeatingStore.getState();
    store.setRoom(parsed);
    if (withLayout) {
      const { items, wanted, placed } = autoLayout(parsed, layoutHeads - coupleHeads, coupleHeads);
      store.setItems(guests.length ? autoAssign(items, guests, groups) : items);
      if (placed < wanted) {
        Alert.alert(
          t('seating.roomTooSmallTitle'),
          t('seating.roomTooSmallBody', { placed, wanted }),
        );
      }
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <BackButton onPress={goBack} />
        <Text style={styles.title}>{t('seating.title')}</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.setupBody, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.setupHeading}>{t('seating.setup.heading')}</Text>
        <Text style={styles.setupText}>{t('seating.setup.body')}</Text>

        <View style={styles.sizeRow}>
          <SizeField label={t('seating.setup.width')} value={width} onChange={setWidth} />
          <Text style={styles.sizeTimes}>×</Text>
          <SizeField label={t('seating.setup.length')} value={length} onChange={setLength} />
        </View>

        <View style={styles.presetRow}>
          {ROOM_PRESETS.map((preset, i) => (
            <Pressable
              key={i}
              style={styles.presetChip}
              onPress={() => {
                void Haptics.selectionAsync();
                setWidth(String(preset.width));
                setLength(String(preset.length));
              }}
            >
              <Text style={styles.presetTitle}>{t(`seating.setup.preset${i}`)}</Text>
              <Text style={styles.presetSize}>
                {preset.width} × {preset.length} m
              </Text>
            </Pressable>
          ))}
        </View>

        {parsed ? (
          <Text style={styles.setupHint}>
            {t('seating.setup.area', { area: Math.round(parsed.width * parsed.length) })}
            {heads > 0 ? ` ${t('seating.setup.tablesNeeded', { heads, tables: tablesNeeded })}` : ''}
          </Text>
        ) : null}

        <Pressable style={styles.primaryButton} onPress={() => start(true)}>
          <Sparkles size={18} color={colors.textPrimary} />
          <Text style={styles.primaryButtonText}>{t('seating.setup.autoLayout')}</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} onPress={() => start(false)}>
          <Text style={styles.secondaryButtonText}>{t('seating.setup.empty')}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function parseRoom(width: string, length: string): Room | null {
  const w = Number(width.replace(',', '.'));
  const l = Number(length.replace(',', '.'));
  const ok = (n: number) => Number.isFinite(n) && n >= MIN_ROOM && n <= MAX_ROOM;
  if (!ok(w) || !ok(l)) return null;
  return { width: Math.round(w * 10) / 10, length: Math.round(l * 10) / 10 };
}

function SizeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.sizeField}>
      <Text style={styles.sizeLabel}>{label}</Text>
      <View style={styles.sizeInputWrap}>
        <TextInput
          style={styles.sizeInput}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          maxLength={4}
          selectTextOnFocus
        />
        <Text style={styles.sizeUnit}>m</Text>
      </View>
    </View>
  );
}

// ── Editor ─────────────────────────────────────────────────────────────────

function Editor({ room }: { room: Room }) {
  const insets = useSafeAreaInsets();
  const items = useSeatingStore((s) => s.items);
  const guests = useGuestsStore((s) => s.guests);
  const groups = useGuestsStore((s) => s.groups);
  const coupleTitle = useCoupleTitle();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<{ w: number; h: number } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [guestsFor, setGuestsFor] = useState<string | null>(null);

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const byId = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);
  const numbers = useMemo(() => tableNumbers(items), [items]);

  const stats = useMemo(() => {
    const seated = new Set(items.flatMap((i) => i.guestIds));
    let seatedHeadsTotal = 0;
    let totalHeads = 0;
    for (const g of guests) {
      totalHeads += headsOf(g);
      if (seated.has(g.id)) seatedHeadsTotal += headsOf(g);
    }
    const seats = items.filter((i) => isTable(i.kind)).reduce((n, i) => n + i.seats, 0);
    const tables = items.filter((i) => i.kind === 'round' || i.kind === 'rect').length;
    return { seated: seatedHeadsTotal, total: totalHeads, seats, tables };
  }, [items, guests]);

  // The map IS the screen: a sheet of drafting paper bigger than any zoom can
  // show, with the room drawn on it to scale. Controls float on top, so the
  // sheet never changes size, and panning is clamped to the room, so it never
  // drifts off like a card.
  const vp = useMemo(
    () => (view ? computeViewport(view, room, insets.top + TOP_UI, insets.bottom + BOTTOM_UI) : null),
    [view, room, insets.top, insets.bottom],
  );
  const ppm = vp?.ppm ?? 0;

  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startTx = useSharedValue(0);
  const startTy = useSharedValue(0);
  const startFx = useSharedValue(0);
  const startFy = useSharedValue(0);

  const deselect = useCallback(() => setSelectedId(null), []);

  const home = useCallback(
    (animated: boolean) => {
      if (!vp) return;
      const x = boundsX(vp, 1);
      const y = boundsY(vp, 1);
      // Wider than the screen: centered. Longer than the screen: start at the
      // head table end (top wall).
      const nx = (x[0] + x[1]) / 2;
      const ny = y[1];
      if (animated) {
        scale.value = withTiming(1, { duration: 240 });
        tx.value = withTiming(nx, { duration: 240 });
        ty.value = withTiming(ny, { duration: 240 });
      } else {
        scale.value = 1;
        tx.value = nx;
        ty.value = ny;
      }
    },
    [vp, scale, tx, ty],
  );

  // Before the first paint, so the room never flashes at the sheet's corner.
  useLayoutEffect(() => {
    home(false);
  }, [home]);

  const gestures = useMemo(() => {
    if (!vp) return null;
    const pan = Gesture.Pan()
      .maxPointers(1)
      .onStart(() => {
        startTx.value = tx.value;
        startTy.value = ty.value;
      })
      .onUpdate((e) => {
        const s = scale.value;
        const bx = boundsX(vp, s);
        const by = boundsY(vp, s);
        tx.value = clamp(startTx.value + e.translationX, bx[0], bx[1]);
        ty.value = clamp(startTy.value + e.translationY, by[0], by[1]);
      })
      .onEnd((e) => {
        const s = scale.value;
        const bx = boundsX(vp, s);
        const by = boundsY(vp, s);
        if (bx[1] > bx[0]) tx.value = withDecay({ velocity: e.velocityX, clamp: [bx[0], bx[1]] });
        if (by[1] > by[0]) ty.value = withDecay({ velocity: e.velocityY, clamp: [by[0], by[1]] });
      });
    // Two fingers: zoom around the point between them, and follow them as
    // they move, like a map.
    const pinch = Gesture.Pinch()
      .onStart((e) => {
        startScale.value = scale.value;
        startTx.value = tx.value;
        startTy.value = ty.value;
        startFx.value = e.focalX;
        startFy.value = e.focalY;
      })
      .onUpdate((e) => {
        const s = clamp(startScale.value * e.scale, vp.minScale, MAX_SCALE);
        const r = s / startScale.value;
        const bx = boundsX(vp, s);
        const by = boundsY(vp, s);
        scale.value = s;
        tx.value = clamp(e.focalX - (startFx.value - startTx.value) * r, bx[0], bx[1]);
        ty.value = clamp(e.focalY - (startFy.value - startTy.value) * r, by[0], by[1]);
      });
    const tap = Gesture.Tap().onEnd((_e, success) => {
      if (success) scheduleOnRN(deselect);
    });
    return { all: Gesture.Simultaneous(pinch, pan, tap), blockers: [pan, tap] as GestureType[] };
  }, [vp, deselect, scale, tx, ty, startScale, startTx, startTy, startFx, startFy]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ] as const,
  }));

  const fit = () => {
    void Haptics.selectionAsync();
    home(true);
  };

  const onSelect = useCallback((id: string) => {
    void Haptics.selectionAsync();
    setSelectedId(id);
  }, []);
  const onMove = useCallback((id: string, x: number, y: number) => {
    useSeatingStore.getState().updateItem(id, { x, y });
  }, []);

  /** Room point (meters) in the middle of the visible map right now. */
  const viewCenter = () => {
    if (!vp) return { x: room.width / 2, y: room.length / 2 };
    const s = scale.value || 1;
    const sx = vp.viewW / 2;
    const sy = (vp.top + vp.bottom) / 2;
    return {
      x: clamp((sx - tx.value) / s / vp.ppm - vp.mx, 0.5, room.width - 0.5),
      y: clamp((sy - ty.value) / s / vp.ppm - vp.my, 0.5, room.length - 0.5),
    };
  };

  const addKind = (kind: ItemKind) => {
    setAddOpen(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const c = viewCenter();
    const item = makeItem(kind, c.x, c.y);
    useSeatingStore.getState().addItem(item);
    setSelectedId(item.id);
  };

  const runAutoLayout = () => {
    const doIt = () => {
      const coupleHeads = guests.filter((g) => g.coupleSlot).reduce((n, g) => n + headsOf(g), 0);
      const heads = guests.length
        ? guestStats(guests).invited - coupleHeads
        : (usePlannerStore.getState().guestEstimate ?? 80);
      const { items: next, wanted, placed } = autoLayout(room, heads, coupleHeads);
      useSeatingStore.getState().setItems(guests.length ? autoAssign(next, guests, groups) : next);
      setSelectedId(null);
      home(true);
      if (placed < wanted) {
        Alert.alert(t('seating.roomTooSmallTitle'), t('seating.roomTooSmallBody', { placed, wanted }));
      }
    };
    if (!items.length) return doIt();
    Alert.alert(t('seating.menu.autoLayoutTitle'), t('seating.menu.autoLayoutBody'), [
      { text: t('seating.cancel'), style: 'cancel' },
      { text: t('seating.menu.replace'), style: 'destructive', onPress: doIt },
    ]);
  };

  const runAutoAssign = () => {
    const tables = items.filter((i) => isTable(i.kind));
    if (!tables.length) {
      Alert.alert(t('seating.noTablesTitle'), t('seating.noTablesBody'));
      return;
    }
    if (!guests.length) {
      Alert.alert(t('seating.noGuestsTitle'), t('seating.noGuestsBody'));
      return;
    }
    const next = autoAssign(items, guests, groups);
    useSeatingStore.getState().setItems(next);
    const seated = new Set(next.flatMap((i) => i.guestIds));
    const left = guests.filter((g) => !seated.has(g.id)).reduce((n, g) => n + headsOf(g), 0);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (left > 0) Alert.alert(t('seating.notEnoughSeatsTitle'), t('seating.notEnoughSeatsBody', { count: left }));
  };

  const runExport = async (kind: 'pdf' | 'print') => {
    try {
      if (kind === 'pdf') await shareSeatingPdf(room, items, guests, coupleTitle);
      else await printSeating(room, items, guests, coupleTitle);
    } catch (error) {
      console.log('Seating export failed:', error);
      Alert.alert(t('guests.couldNotExport'), t('guests.tryAgain'));
    }
  };

  const menuActions: MenuAction[] = [
    { label: t('seating.menu.roomSize'), onPress: () => setRoomOpen(true) },
    { label: t('seating.menu.autoLayout'), onPress: runAutoLayout },
    { label: t('seating.menu.autoAssign'), onPress: runAutoAssign },
    { label: t('seating.menu.exportPdf'), onPress: () => runExport('pdf') },
    { label: t('seating.menu.print'), onPress: () => runExport('print') },
    {
      label: t('seating.menu.clearGuests'),
      destructive: true,
      onPress: () =>
        Alert.alert(t('seating.menu.clearGuestsTitle'), t('seating.menu.clearGuestsBody'), [
          { text: t('seating.cancel'), style: 'cancel' },
          { text: t('seating.menu.clear'), style: 'destructive', onPress: () => useSeatingStore.getState().clearGuests() },
        ]),
    },
    {
      label: t('seating.menu.startOver'),
      destructive: true,
      onPress: () =>
        Alert.alert(t('seating.menu.startOverTitle'), t('seating.menu.startOverBody'), [
          { text: t('seating.cancel'), style: 'cancel' },
          { text: t('seating.menu.startOverConfirm'), style: 'destructive', onPress: () => useSeatingStore.getState().reset() },
        ]),
    },
    // Dev builds only: a fake crowd to try the chart with. Never in the store.
    ...(__DEV__
      ? [
          {
            label: 'DEV: + 80 convidados de teste',
            onPress: () => Alert.alert('Teste', `${seedTestGuests(80)} convidados de teste adicionados.`),
          },
          {
            label: 'DEV: apagar convidados de teste',
            destructive: true,
            onPress: () => Alert.alert('Teste', `${clearTestGuests()} convidados de teste apagados.`),
          },
        ]
      : []),
  ];

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!view || view.w !== width || view.h !== height) setView({ w: width, h: height });
  };

  return (
    <View style={styles.mapScreen}>
      <StatusBar style="dark" />

      {/* The map: full screen, under everything. */}
      <View style={StyleSheet.absoluteFill} onLayout={onLayout} collapsable={false}>
        {vp && gestures && (
          <GestureDetector gesture={gestures.all}>
            <View style={StyleSheet.absoluteFill} collapsable={false}>
              <Animated.View
                style={[styles.paper, { width: vp.sheetW, height: vp.sheetH }, sheetStyle]}
              >
                <View
                  style={[styles.floor, { left: vp.rx0, top: vp.ry0, width: vp.rw, height: vp.rh }]}
                  pointerEvents="none"
                />
                <Grid vp={vp} />
                <View
                  pointerEvents="none"
                  style={[
                    styles.walls,
                    {
                      left: vp.rx0 - vp.wall,
                      top: vp.ry0 - vp.wall,
                      width: vp.rw + vp.wall * 2,
                      height: vp.rh + vp.wall * 2,
                      borderWidth: vp.wall,
                    },
                  ]}
                />
                <View
                  style={[styles.itemsLayer, { left: vp.rx0, top: vp.ry0, width: vp.rw, height: vp.rh }]}
                  pointerEvents="box-none"
                >
                  {items.map((item) => (
                    <PlanItem
                      key={item.id}
                      item={item}
                      room={room}
                      ppm={ppm}
                      selected={item.id === selectedId}
                      title={itemTitle(item, numbers)}
                      number={numbers.get(item.id)}
                      taken={isTable(item.kind) ? seatedHeads(item, byId) : 0}
                      scale={scale}
                      blockers={gestures.blockers}
                      onSelect={onSelect}
                      onMove={onMove}
                    />
                  ))}
                </View>
              </Animated.View>
            </View>
          </GestureDetector>
        )}
      </View>

      {items.length === 0 && (
        <View style={styles.emptyHint} pointerEvents="none">
          <Text style={styles.emptyHintText}>{t('seating.emptyHint')}</Text>
        </View>
      )}

      {/* Floating top controls */}
      <View style={[styles.topFloat, { top: insets.top + 8 }]} pointerEvents="box-none">
        <GlassCircle label={t('seating.back')} onPress={goBack}>
          <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2.2} />
        </GlassCircle>
        <View style={styles.glassShadow} pointerEvents="none">
          <GlassSurface shape="capsule" bordered={false} style={styles.titleGlass}>
            <Text style={styles.floatTitle} numberOfLines={1}>
              {t('seating.title')}
            </Text>
            <Text style={styles.floatSub}>
              {room.width} × {room.length} m
            </Text>
          </GlassSurface>
        </View>
        <View style={styles.flex1} pointerEvents="none" />
        <GlassCircle label={t('seating.fit')} onPress={fit}>
          <Maximize2 size={18} color={colors.textPrimary} />
        </GlassCircle>
        <GlassCircle label={t('seating.menu.title')} onPress={() => setMenuOpen(true)}>
          <Ellipsis size={20} color={colors.textPrimary} />
        </GlassCircle>
      </View>

      {/* Floating bottom panel */}
      <View style={[styles.bottomFloat, { bottom: insets.bottom + 12 }]} pointerEvents="box-none">
        <View style={styles.panelShadow}>
          <GlassSurface shape="roundedRectangle" cornerRadius={26} bordered={false} style={styles.panel}>
            {selected ? (
              <SelectionBar
                item={selected}
                title={itemTitle(selected, numbers)}
                taken={isTable(selected.kind) ? seatedHeads(selected, byId) : 0}
                onGuests={() => setGuestsFor(selected.id)}
                onDone={deselect}
                onDuplicate={() => {
                  const id = useSeatingStore.getState().duplicateItem(selected.id);
                  if (id) setSelectedId(id);
                }}
                onDelete={() => {
                  const id = selected.id;
                  const remove = () => {
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    useSeatingStore.getState().removeItem(id);
                    setSelectedId(null);
                  };
                  // Seated guests go back to "without a table": say so first.
                  const seatedGuests = selected.guestIds.filter((g) => byId.has(g)).length;
                  if (!seatedGuests) return remove();
                  Alert.alert(
                    t('seating.deleteConfirmTitle', { name: itemTitle(selected, numbers) }),
                    t('seating.deleteConfirmBody', { count: seatedGuests }),
                    [
                      { text: t('seating.cancel'), style: 'cancel' },
                      { text: t('seating.delete'), style: 'destructive', onPress: remove },
                    ],
                  );
                }}
              />
            ) : (
              <>
                <Text style={styles.statsLine}>
                  {t('seating.stats', {
                    seated: stats.seated,
                    total: stats.total,
                    tables: stats.tables,
                    seats: stats.seats,
                  })}
                </Text>
                <View style={styles.actionRow}>
                  <Pressable style={[styles.actionButton, styles.actionPrimary]} onPress={() => setAddOpen(true)}>
                    <Plus size={18} color={colors.textPrimary} />
                    <Text style={styles.actionText}>{t('seating.add')}</Text>
                  </Pressable>
                  <Pressable style={styles.actionButton} onPress={runAutoAssign}>
                    <Users size={18} color={colors.textPrimary} />
                    <Text style={styles.actionText}>{t('seating.seatEveryone')}</Text>
                  </Pressable>
                  <Pressable
                    style={styles.actionButtonIcon}
                    onPress={() => runExport('pdf')}
                    accessibilityLabel={t('seating.menu.exportPdf')}
                  >
                    <Download size={18} color={colors.textPrimary} />
                  </Pressable>
                </View>
              </>
            )}
          </GlassSurface>
        </View>
      </View>

      <AddSheet visible={addOpen} onClose={() => setAddOpen(false)} onPick={addKind} />
      <MenuSheet visible={menuOpen} actions={menuActions} onClose={() => setMenuOpen(false)} />
      <RoomSheet visible={roomOpen} room={room} onClose={() => setRoomOpen(false)} />
      <TableGuestsSheet tableId={guestsFor} numbers={numbers} onClose={() => setGuestsFor(null)} />
    </View>
  );
}

// ── Viewport ───────────────────────────────────────────────────────────────

/** Space the floating controls take, above the safe areas. */
const TOP_UI = 60;
const BOTTOM_UI = 150;
const MAX_SCALE = 6;

type Viewport = {
  viewW: number;
  viewH: number;
  /** px per meter at zoom 1 (room width fills the screen). */
  ppm: number;
  /** Sheet margin around the room, in meters. */
  mx: number;
  my: number;
  sheetW: number;
  sheetH: number;
  /** Room rect on the sheet, px at zoom 1. */
  rx0: number;
  ry0: number;
  rw: number;
  rh: number;
  wall: number;
  /** Visible band between the floating controls, screen px. */
  top: number;
  bottom: number;
  minScale: number;
};

function computeViewport(view: { w: number; h: number }, room: Room, top: number, bottomUi: number): Viewport {
  const bottom = view.h - bottomUi;
  const band = Math.max(100, bottom - top);
  // Half a meter of floor outside each wall, so the walls never touch the edge.
  const ppm = view.w / (room.width + 1);
  const minScale = Math.max(0.25, Math.min(1, band / ((room.length + 1) * ppm)));
  // Enough paper that even fully zoomed out the screen is all sheet.
  const mx = Math.max(4, (view.w / (ppm * minScale) - room.width) / 2 + 2);
  const my = Math.max(4, (view.h / (ppm * minScale) - room.length) / 2 + 2);
  return {
    viewW: view.w,
    viewH: view.h,
    ppm,
    mx,
    my,
    sheetW: (room.width + mx * 2) * ppm,
    sheetH: (room.length + my * 2) * ppm,
    rx0: mx * ppm,
    ry0: my * ppm,
    rw: room.width * ppm,
    rh: room.length * ppm,
    wall: Math.max(1.5, 0.05 * ppm),
    top,
    bottom,
    minScale,
  };
}

/**
 * Allowed translateX at a zoom: a room narrower than the screen stays
 * centered; a wider one scrolls, but its walls never leave the edges.
 */
function boundsX(vp: Viewport, s: number): [number, number] {
  'worklet';
  const pad = 0.5 * vp.ppm * s;
  const w = vp.rw * s;
  const off = vp.rx0 * s;
  if (w + pad * 2 <= vp.viewW) {
    const c = (vp.viewW - w) / 2 - off;
    return [c, c];
  }
  return [vp.viewW - pad - w - off, pad - off];
}

/** Same, vertically, inside the band between the floating controls. */
function boundsY(vp: Viewport, s: number): [number, number] {
  'worklet';
  const pad = 0.5 * vp.ppm * s;
  const h = vp.rh * s;
  const off = vp.ry0 * s;
  const band = vp.bottom - vp.top;
  if (h + pad * 2 <= band) {
    const c = vp.top + (band - h) / 2 - off;
    return [c, c];
  }
  return [vp.bottom - pad - h - off, vp.top + pad - off];
}

function GlassCircle({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={styles.glassShadowCircle}>
      <GlassSurface shape="circle" bordered={false} style={styles.glassCircle}>
        {children}
      </GlassSurface>
    </Pressable>
  );
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.navigate('/(tabs)/plan');
}

// ── Canvas pieces ──────────────────────────────────────────────────────────

/** Drafting grid over the whole sheet, aligned to the room: 1 m and 5 m lines. */
const Grid = memo(function Grid({ vp }: { vp: Viewport }) {
  const lines: React.ReactNode[] = [];
  const fromX = -Math.floor(vp.mx);
  const toX = Math.ceil(vp.sheetW / vp.ppm - vp.mx);
  for (let m = fromX; m <= toX; m++) {
    const major = m % 5 === 0;
    lines.push(
      <View
        key={`v${m}`}
        style={[styles.gridLine, major && styles.gridMajor, { left: vp.rx0 + m * vp.ppm, top: 0, height: vp.sheetH, width: major ? 1 : StyleSheet.hairlineWidth }]}
      />,
    );
  }
  const fromY = -Math.floor(vp.my);
  const toY = Math.ceil(vp.sheetH / vp.ppm - vp.my);
  for (let m = fromY; m <= toY; m++) {
    const major = m % 5 === 0;
    lines.push(
      <View
        key={`h${m}`}
        style={[styles.gridLine, major && styles.gridMajor, { top: vp.ry0 + m * vp.ppm, left: 0, width: vp.sheetW, height: major ? 1 : StyleSheet.hairlineWidth }]}
      />,
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {lines}
    </View>
  );
});

type PlanItemProps = {
  item: SeatingItem;
  room: Room;
  ppm: number;
  selected: boolean;
  title: string;
  number: number | undefined;
  taken: number;
  scale: SharedValue<number>;
  blockers: GestureType[];
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
};

const PlanItem = memo(function PlanItem({
  item,
  room,
  ppm,
  selected,
  title,
  number,
  taken,
  scale,
  blockers,
  onSelect,
  onMove,
}: PlanItemProps) {
  const x = useSharedValue(item.x);
  const y = useSharedValue(item.y);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  // External changes (auto layout, room resize, duplicate) move the shared
  // values; a drag already left them at the committed spot, so no jump.
  useEffect(() => {
    if (x.value !== item.x) x.value = item.x;
    if (y.value !== item.y) y.value = item.y;
  }, [item.x, item.y, x, y]);

  const fp = footprint(item);
  const fw = fp.w * ppm;
  const fh = fp.h * ppm;
  const W = room.width;
  const L = room.length;
  const id = item.id;

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .maxPointers(1)
      .minDistance(3)
      .onStart(() => {
        startX.value = x.value;
        startY.value = y.value;
        scheduleOnRN(onSelect, id);
      })
      .onUpdate((e) => {
        const k = ppm * scale.value;
        x.value = clamp(startX.value + e.translationX / k, 0, W);
        y.value = clamp(startY.value + e.translationY / k, 0, L);
      })
      .onEnd(() => {
        const nx = Math.round(x.value / SNAP) * SNAP;
        const ny = Math.round(y.value / SNAP) * SNAP;
        x.value = Math.round(nx * 100) / 100;
        y.value = Math.round(ny * 100) / 100;
        scheduleOnRN(onMove, id, x.value, y.value);
      });
    const tap = Gesture.Tap().onEnd((_e, success) => {
      if (success) scheduleOnRN(onSelect, id);
    });
    for (const b of blockers) {
      pan.blocksExternalGesture(b);
      tap.blocksExternalGesture(b);
    }
    return Gesture.Race(pan, tap);
  }, [id, ppm, W, L, blockers, onSelect, onMove, scale, startX, startY, x, y]);

  const rotation = item.rotation;
  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value * ppm - fw / 2 },
      { translateY: y.value * ppm - fh / 2 },
      { rotate: `${rotation}deg` },
    ] as const,
  }));

  const tw = item.w * ppm;
  const th = item.h * ppm;
  const table = isTable(item.kind);
  const chairs = table ? chairPositions(item) : [];
  const cs = CHAIR_SIZE * ppm;
  // Where the table top sits inside the footprint box.
  const topOffset = item.kind === 'couple' ? fh - th : (fh - th) / 2;
  const centerY = item.kind === 'couple' ? topOffset + th / 2 : fh / 2;

  const round = item.kind === 'round' || item.kind === 'cake';
  const fontSize = clamp((table ? 0.42 : 0.3) * ppm, 8, 15);
  const label = table && number && !item.label ? String(number) : title;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.item, { width: fw, height: fh }, animStyle]}>
        {chairs.map((c, i) => (
          <View
            key={i}
            style={[
              styles.chair,
              {
                width: cs,
                height: cs,
                borderRadius: cs / 2,
                left: fw / 2 + c.x * ppm - cs / 2,
                top: centerY + c.y * ppm - cs / 2,
              },
              i < taken && styles.chairTaken,
            ]}
          />
        ))}
        <View
          style={[
            styles.furniture,
            kindStyle(item.kind),
            {
              width: tw,
              height: th,
              left: (fw - tw) / 2,
              top: topOffset,
              borderRadius: round ? tw / 2 : Math.min(6, th / 4),
            },
            selected && styles.furnitureSelected,
          ]}
        >
          <Text
            numberOfLines={2}
            adjustsFontSizeToFit
            style={[
              styles.itemLabel,
              { fontSize, transform: [{ rotate: `${-rotation}deg` }] },
              item.kind === 'entrance' && styles.entranceLabel,
            ]}
          >
            {label}
          </Text>
        </View>
        {selected && <View style={[styles.selectRing, { width: fw + 8, height: fh + 8 }]} pointerEvents="none" />}
      </Animated.View>
    </GestureDetector>
  );
});

function kindStyle(kind: ItemKind) {
  switch (kind) {
    case 'round':
    case 'rect':
    case 'couple':
      return styles.kindTable;
    case 'dance':
      return styles.kindDance;
    case 'entrance':
      return styles.kindEntrance;
    case 'kids':
    case 'lounge':
    case 'photo':
      return styles.kindZone;
    default:
      return styles.kindFurniture;
  }
}

// ── Selection toolbar ──────────────────────────────────────────────────────

function SelectionBar({
  item,
  title,
  taken,
  onGuests,
  onDone,
  onDuplicate,
  onDelete,
}: {
  item: SeatingItem;
  title: string;
  taken: number;
  onGuests: () => void;
  onDone: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const store = useSeatingStore.getState;
  const table = isTable(item.kind);

  const rotate = () => {
    void Haptics.selectionAsync();
    store().updateItem(item.id, { rotation: (item.rotation + 45) % 360 });
  };
  const seats = (delta: number) => {
    void Haptics.selectionAsync();
    store().setSeats(item.id, item.seats + delta);
  };
  const resize = (axis: 'w' | 'h', delta: number) => {
    void Haptics.selectionAsync();
    const v = Math.max(0.5, Math.min(40, Math.round((item[axis] + delta) * 10) / 10));
    store().updateItem(item.id, axis === 'w' ? { w: v } : { h: v });
  };

  return (
    <View style={styles.selBar}>
      <View style={styles.selHeader}>
        <View style={styles.selTitleWrap}>
          <Text style={styles.selTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.selSub}>
            {table
              ? t('seating.seatsTaken', { taken, seats: item.seats })
              : `${fmtM(item.w)} × ${fmtM(item.h)}`}
          </Text>
        </View>
        {/* Always in sight, not at the far end of the tool row. */}
        <Pressable
          style={styles.deleteButton}
          onPress={onDelete}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('seating.delete')}
        >
          <Trash2 size={18} color={colors.error} />
        </Pressable>
        <Pressable style={styles.doneButton} onPress={onDone} hitSlop={6}>
          <Check size={16} color={colors.textPrimary} />
          <Text style={styles.doneText}>{t('seating.done')}</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.selTools}>
        {table && (
          <Pressable style={[styles.tool, styles.toolPrimary]} onPress={onGuests}>
            <Users size={17} color={colors.textPrimary} />
            <Text style={styles.toolText}>{t('seating.guests')}</Text>
          </Pressable>
        )}
        {table ? (
          <Stepper
            label={t('seating.seats')}
            value={String(item.seats)}
            onMinus={() => seats(-1)}
            onPlus={() => seats(1)}
            minusDisabled={item.seats <= MIN_SEATS[item.kind]}
            plusDisabled={item.seats >= MAX_SEATS[item.kind]}
          />
        ) : (
          <>
            <Stepper label={t('seating.width')} value={fmtM(item.w)} onMinus={() => resize('w', -0.5)} onPlus={() => resize('w', 0.5)} />
            <Stepper label={t('seating.depth')} value={fmtM(item.h)} onMinus={() => resize('h', -0.5)} onPlus={() => resize('h', 0.5)} />
          </>
        )}
        <Pressable style={styles.tool} onPress={rotate}>
          <RotateCw size={17} color={colors.textPrimary} />
          <Text style={styles.toolText}>{t('seating.rotate')}</Text>
        </Pressable>
        <Pressable style={styles.tool} onPress={onDuplicate}>
          <Copy size={17} color={colors.textPrimary} />
          <Text style={styles.toolText}>{t('seating.duplicate')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Stepper({
  label,
  value,
  onMinus,
  onPlus,
  minusDisabled,
  plusDisabled,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  minusDisabled?: boolean;
  plusDisabled?: boolean;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable style={styles.stepBtn} onPress={onMinus} disabled={minusDisabled} hitSlop={4}>
        <Minus size={15} color={minusDisabled ? colors.textTertiary : colors.textPrimary} />
      </Pressable>
      <View style={styles.stepMid}>
        <Text style={styles.stepValue}>{value}</Text>
        <Text style={styles.stepLabel}>{label}</Text>
      </View>
      <Pressable style={styles.stepBtn} onPress={onPlus} disabled={plusDisabled} hitSlop={4}>
        <Plus size={15} color={plusDisabled ? colors.textTertiary : colors.textPrimary} />
      </Pressable>
    </View>
  );
}

// ── Sheets ─────────────────────────────────────────────────────────────────

function BottomSheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>{children}</View>
    </Modal>
  );
}

function AddSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (k: ItemKind) => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text style={styles.sheetTitle}>{t('seating.addTitle')}</Text>
      <View style={styles.paletteGrid}>
        {PALETTE.map((kind) => (
          <Pressable key={kind} style={styles.paletteTile} onPress={() => onPick(kind)}>
            <PaletteIcon kind={kind} />
            <Text style={styles.paletteText} numberOfLines={2}>
              {KIND_LABEL(kind)}
            </Text>
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
}

function PaletteIcon({ kind }: { kind: ItemKind }) {
  const preview = makeItem(kind, 0, 0);
  const fp = footprint(preview);
  const k = 34 / Math.max(fp.w, fp.h);
  const chairs = isTable(kind) ? chairPositions(preview) : [];
  const tw = preview.w * k;
  const th = preview.h * k;
  const fw = fp.w * k;
  const fh = fp.h * k;
  const topOffset = kind === 'couple' ? fh - th : (fh - th) / 2;
  const centerY = kind === 'couple' ? topOffset + th / 2 : fh / 2;
  const cs = Math.max(4, CHAIR_SIZE * k);
  const round = kind === 'round' || kind === 'cake';
  return (
    <View style={styles.paletteIconBox}>
      <View style={{ width: fw, height: fh }}>
        {chairs.map((c, i) => (
          <View
            key={i}
            style={[styles.chair, { width: cs, height: cs, borderRadius: cs / 2, left: fw / 2 + c.x * k - cs / 2, top: centerY + c.y * k - cs / 2 }]}
          />
        ))}
        <View
          style={[
            styles.furniture,
            kindStyle(kind),
            { width: tw, height: Math.max(th, 3), left: (fw - tw) / 2, top: topOffset, borderRadius: round ? tw / 2 : 3 },
          ]}
        />
      </View>
    </View>
  );
}

type MenuAction = { label: string; onPress: () => void; destructive?: boolean };

function MenuSheet({ visible, actions, onClose }: { visible: boolean; actions: MenuAction[]; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {actions.map((action) => (
        <Pressable
          key={action.label}
          style={styles.menuRow}
          onPress={() => {
            onClose();
            // Let the sheet close before an Alert or another sheet opens.
            setTimeout(action.onPress, 250);
          }}
        >
          <Text style={[styles.menuText, action.destructive && { color: colors.error }]}>{action.label}</Text>
        </Pressable>
      ))}
    </BottomSheet>
  );
}

function RoomSheet({ visible, room, onClose }: { visible: boolean; room: Room; onClose: () => void }) {
  const [width, setWidth] = useState(String(room.width));
  const [length, setLength] = useState(String(room.length));

  useEffect(() => {
    if (visible) {
      setWidth(String(room.width));
      setLength(String(room.length));
    }
  }, [visible, room.width, room.length]);

  const save = () => {
    const parsed = parseRoom(width, length);
    if (!parsed) {
      Alert.alert(t('seating.setup.invalidTitle'), t('seating.setup.invalidBody', { min: MIN_ROOM, max: MAX_ROOM }));
      return;
    }
    useSeatingStore.getState().setRoom(parsed);
    onClose();
  };

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'position' : undefined}>
        <Text style={styles.sheetTitle}>{t('seating.menu.roomSize')}</Text>
        <View style={styles.sizeRow}>
          <SizeField label={t('seating.setup.width')} value={width} onChange={setWidth} />
          <Text style={styles.sizeTimes}>×</Text>
          <SizeField label={t('seating.setup.length')} value={length} onChange={setLength} />
        </View>
        <Pressable style={[styles.primaryButton, { marginTop: 16 }]} onPress={save}>
          <Text style={styles.primaryButtonText}>{t('seating.save')}</Text>
        </Pressable>
      </KeyboardAvoidingView>
    </BottomSheet>
  );
}

type GuestRow = { guest: Guest; tableTitle?: string };

function TableGuestsSheet({
  tableId,
  numbers,
  onClose,
}: {
  tableId: string | null;
  numbers: Map<string, number>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const items = useSeatingStore((s) => s.items);
  const guests = useGuestsStore((s) => s.guests);
  const [search, setSearch] = useState('');
  const table = items.find((i) => i.id === tableId) ?? null;
  const [name, setName] = useState('');

  useEffect(() => {
    if (tableId) {
      setSearch('');
      setName(useSeatingStore.getState().items.find((i) => i.id === tableId)?.label ?? '');
    }
  }, [tableId]);

  const byId = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);

  const sections = useMemo(() => {
    if (!table) return [];
    const q = search.trim().toLowerCase();
    const match = (g: Guest) => !q || g.name.toLowerCase().includes(q);
    const tableOf = new Map<string, SeatingItem>();
    for (const item of items) for (const id of item.guestIds) tableOf.set(id, item);

    const here: GuestRow[] = table.guestIds
      .map((id) => byId.get(id))
      .filter((g): g is Guest => !!g)
      .map((guest) => ({ guest }));
    const free: GuestRow[] = guests
      .filter((g) => !tableOf.has(g.id) && match(g))
      .sort((a, b) => (a.status === 'attending' ? -1 : 0) - (b.status === 'attending' ? -1 : 0) || a.name.localeCompare(b.name))
      .map((guest) => ({ guest }));
    const elsewhere: GuestRow[] = guests
      .filter((g) => tableOf.has(g.id) && tableOf.get(g.id)!.id !== table.id && match(g))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((guest) => ({ guest, tableTitle: itemTitle(tableOf.get(guest.id)!, numbers) }));

    return [
      { key: 'here', title: t('seating.sheet.atThisTable'), data: here },
      { key: 'free', title: t('seating.sheet.noTable'), data: free },
      { key: 'elsewhere', title: t('seating.sheet.otherTables'), data: elsewhere },
    ].filter((s) => s.data.length > 0 || s.key === 'here');
  }, [table, items, guests, byId, search, numbers]);

  if (!table) return null;

  const taken = seatedHeads(table, byId);
  const freeSeats = table.seats - taken;

  const seat = (guest: Guest) => {
    if (headsOf(guest) > freeSeats) {
      Alert.alert(t('seating.sheet.fullTitle'), t('seating.sheet.fullBody', { seats: table.seats }));
      return;
    }
    void Haptics.selectionAsync();
    useSeatingStore.getState().seatGuest(table.id, guest.id);
  };
  const unseat = (guest: Guest) => {
    void Haptics.selectionAsync();
    useSeatingStore.getState().unseatGuest(guest.id);
  };

  const close = () => {
    const label = name.trim();
    if (label !== table.label) useSeatingStore.getState().updateItem(table.id, { label });
    onClose();
  };

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <View style={[styles.guestSheet, { paddingTop: Platform.OS === 'android' ? insets.top + 12 : 16 }]}>
        <View style={styles.guestSheetHeader}>
          <TextInput
            style={styles.tableNameInput}
            value={name}
            onChangeText={setName}
            placeholder={itemTitle({ ...table, label: '' }, numbers)}
            placeholderTextColor={colors.textPrimary}
            returnKeyType="done"
            maxLength={40}
          />
          <Pressable style={styles.doneButton} onPress={close} hitSlop={6}>
            <Text style={styles.doneText}>{t('seating.done')}</Text>
          </Pressable>
        </View>
        <Text style={styles.guestSheetSub}>
          {t('seating.seatsTaken', { taken, seats: table.seats })}
          {freeSeats > 0 ? ` · ${t('seating.sheet.freeSeats', { count: freeSeats })}` : ` · ${t('seating.sheet.full')}`}
        </Text>

        <View style={styles.searchWrap}>
          <Search size={16} color={colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={t('seating.sheet.search')}
            placeholderTextColor={colors.textTertiary}
            autoCorrect={false}
          />
        </View>

        <SectionList
          sections={sections}
          keyExtractor={(row) => row.guest.id}
          keyboardShouldPersistTaps="handled"
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          renderSectionHeader={({ section }) => (
            <Text style={styles.sheetSection}>
              {section.title}
              {section.key === 'here' && section.data.length === 0 ? '' : ` (${section.data.length})`}
            </Text>
          )}
          renderSectionFooter={({ section }) =>
            section.key === 'here' && section.data.length === 0 ? (
              <Text style={styles.sheetEmpty}>
                {guests.length ? t('seating.sheet.emptyTable') : t('seating.sheet.noGuestsYet')}
              </Text>
            ) : null
          }
          renderItem={({ item: row, section }) => {
            const here = section.key === 'here';
            return (
              <Pressable style={styles.guestRow} onPress={() => (here ? unseat(row.guest) : seat(row.guest))}>
                <View style={styles.guestRowMain}>
                  <Text style={styles.guestName} numberOfLines={1}>
                    {row.guest.name}
                    {row.guest.plusOne ? <Text style={styles.plusOne}>  +1</Text> : null}
                  </Text>
                  <Text style={styles.guestMeta} numberOfLines={1}>
                    {row.tableTitle
                      ? row.tableTitle
                      : row.guest.status === 'attending'
                        ? t('guests.statusAttending')
                        : t('guests.statusWaiting')}
                  </Text>
                </View>
                <View style={[styles.rowAction, here && styles.rowActionRemove]}>
                  {here ? <X size={16} color={colors.error} /> : <Plus size={16} color={colors.textPrimary} />}
                </View>
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundPrimary },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 10,
    gap: 12,
  },
  title: {
    flex: 1,
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h2,
    color: colors.textPrimary,
  },

  // Setup
  setupBody: { paddingHorizontal: 20, paddingTop: 12, gap: 14 },
  setupHeading: { fontFamily: typography.fonts.title, fontSize: typography.sizes.h1, color: colors.textPrimary },
  setupText: { fontFamily: typography.fonts.regular, fontSize: typography.sizes.body, lineHeight: 22, color: colors.textSecondary },
  sizeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 6 },
  sizeTimes: { fontFamily: typography.fonts.medium, fontSize: 22, color: colors.textSecondary, paddingBottom: 14 },
  sizeField: { flex: 1, gap: 6 },
  sizeLabel: { fontFamily: typography.fonts.semibold, fontSize: typography.sizes.caption, color: colors.textSecondary },
  sizeInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
  },
  sizeInput: {
    flex: 1,
    paddingVertical: 14,
    fontFamily: typography.fonts.bold,
    fontSize: 24,
    color: colors.textPrimary,
  },
  sizeUnit: { fontFamily: typography.fonts.medium, fontSize: 16, color: colors.textSecondary },
  presetRow: { flexDirection: 'row', gap: 8 },
  presetChip: {
    flex: 1,
    backgroundColor: colors.surface2,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  presetTitle: { fontFamily: typography.fonts.semibold, fontSize: typography.sizes.caption, color: colors.textPrimary },
  presetSize: { fontFamily: typography.fonts.regular, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  setupHint: { fontFamily: typography.fonts.regular, fontSize: typography.sizes.caption, lineHeight: 18, color: colors.textSecondary },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.accent,
    borderRadius: 18,
    paddingVertical: 16,
    marginTop: 8,
  },
  primaryButtonText: { fontFamily: typography.fonts.bold, fontSize: typography.sizes.button, color: colors.textPrimary },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 18,
    paddingVertical: 16,
  },
  secondaryButtonText: { fontFamily: typography.fonts.semibold, fontSize: typography.sizes.button, color: colors.textPrimary },

  // Map
  mapScreen: { flex: 1, backgroundColor: '#EDE5E2' },
  paper: {
    position: 'absolute',
    left: 0,
    top: 0,
    transformOrigin: 'left top',
    // Paper outside the walls: a shade darker than the floor.
    backgroundColor: '#EDE5E2',
  },
  floor: { position: 'absolute', backgroundColor: '#FFFDFC' },
  walls: { position: 'absolute', borderColor: ZINC[500] },
  itemsLayer: { position: 'absolute' },
  gridLine: { position: 'absolute', backgroundColor: 'rgba(113,113,122,0.10)' },
  gridMajor: { backgroundColor: 'rgba(113,113,122,0.20)' },
  flex1: { flex: 1 },
  topFloat: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  glassShadow: {
    borderRadius: 999,
    shadowColor: '#3A2E14',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6,
  },
  glassShadowCircle: {
    borderRadius: 22,
    shadowColor: '#3A2E14',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6,
  },
  glassCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'rgba(255,255,255,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleGlass: {
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  floatTitle: { fontFamily: typography.fonts.title, fontSize: 16, color: colors.textPrimary },
  floatSub: { fontFamily: typography.fonts.regular, fontSize: 11, color: colors.textSecondary },
  bottomFloat: { position: 'absolute', left: 12, right: 12 },
  panelShadow: {
    borderRadius: 26,
    shadowColor: '#3A2E14',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 10,
  },
  panel: {
    borderRadius: 26,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  emptyHint: { position: 'absolute', left: 40, right: 40, top: '45%', alignItems: 'center' },
  emptyHintText: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  item: { position: 'absolute', left: 0, top: 0 },
  chair: {
    position: 'absolute',
    backgroundColor: colors.backgroundSecondary,
    borderWidth: 1,
    borderColor: colors.accentDeep,
  },
  chairTaken: { backgroundColor: colors.accent, borderColor: colors.accentDeep },
  furniture: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: ZINC[400],
    overflow: 'hidden',
  },
  furnitureSelected: { borderColor: colors.accentDeep, borderWidth: 2.5 },
  selectRing: {
    position: 'absolute',
    left: -4,
    top: -4,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.accentDeep,
    borderStyle: 'dashed',
  },
  kindTable: { backgroundColor: colors.backgroundSecondary },
  kindDance: { backgroundColor: 'rgba(244,206,213,0.55)', borderStyle: 'dashed' },
  kindZone: { backgroundColor: 'rgba(245,237,234,0.8)', borderStyle: 'dashed' },
  kindFurniture: { backgroundColor: colors.surface2 },
  kindEntrance: { backgroundColor: colors.accentDeep, borderColor: colors.accentDeep, overflow: 'visible' },
  itemLabel: {
    fontFamily: typography.fonts.bold,
    color: ZINC[600],
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  entranceLabel: { position: 'absolute', top: -16, width: 120, color: colors.accentDeep },

  // Bottom
  statsLine: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 10,
  },
  actionRow: { flexDirection: 'row', gap: 8 },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surface2,
    borderRadius: 16,
    paddingVertical: 14,
  },
  actionPrimary: { backgroundColor: colors.accent },
  actionButtonIcon: {
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 16,
  },
  actionText: { fontFamily: typography.fonts.semibold, fontSize: 14, color: colors.textPrimary },

  selBar: { gap: 10 },
  selHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  selTitleWrap: { flex: 1 },
  selTitle: { fontFamily: typography.fonts.title, fontSize: typography.sizes.h3, color: colors.textPrimary },
  selSub: { fontFamily: typography.fonts.regular, fontSize: typography.sizes.caption, color: colors.textSecondary, marginTop: 1 },
  deleteButton: {
    width: 36,
    height: 36,
    borderRadius: 14,
    backgroundColor: 'rgba(208,138,131,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface2,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  doneText: { fontFamily: typography.fonts.semibold, fontSize: 14, color: colors.textPrimary },
  selTools: { gap: 8, paddingRight: 8 },
  tool: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.surface2,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 56,
  },
  toolPrimary: { backgroundColor: colors.accent },
  toolText: { fontFamily: typography.fonts.semibold, fontSize: 11, color: colors.textPrimary },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 14,
    minHeight: 56,
  },
  stepBtn: { paddingHorizontal: 10, height: 56, justifyContent: 'center' },
  stepMid: { alignItems: 'center', minWidth: 44 },
  stepValue: { fontFamily: typography.fonts.bold, fontSize: 14, color: colors.textPrimary },
  stepLabel: { fontFamily: typography.fonts.regular, fontSize: 10, color: colors.textSecondary },

  // Sheets
  backdrop: { flex: 1, backgroundColor: 'rgba(46,36,41,0.28)' },
  sheet: {
    backgroundColor: colors.backgroundPrimary,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 20,
    paddingHorizontal: 20,
  },
  sheetTitle: {
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h2,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  paletteTile: {
    width: '23%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  paletteIconBox: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  paletteText: {
    fontFamily: typography.fonts.semibold,
    fontSize: 11,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  menuRow: {
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  menuText: { fontFamily: typography.fonts.medium, fontSize: 16, color: colors.textPrimary },

  guestSheet: { flex: 1, backgroundColor: colors.backgroundPrimary, paddingHorizontal: 20 },
  guestSheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tableNameInput: {
    flex: 1,
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h2,
    color: colors.textPrimary,
    paddingVertical: 6,
  },
  guestSheetSub: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    marginBottom: 12,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface2,
    borderRadius: 14,
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 11,
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
  },
  sheetSection: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 18,
    marginBottom: 6,
  },
  sheetEmpty: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textTertiary,
    paddingVertical: 8,
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 10,
  },
  guestRowMain: { flex: 1 },
  guestName: { fontFamily: typography.fonts.medium, fontSize: typography.sizes.body, color: colors.textPrimary },
  plusOne: { fontFamily: typography.fonts.semibold, fontSize: typography.sizes.caption, color: colors.accentDeep },
  guestMeta: { fontFamily: typography.fonts.regular, fontSize: typography.sizes.caption, color: colors.textSecondary, marginTop: 2 },
  rowAction: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.accentBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowActionRemove: { backgroundColor: 'rgba(208,138,131,0.14)' },
});

export default function SeatingRoute() {
  return (
    <PremiumOnly title={t('seating.premiumTitle')}>
      <SeatingScreen />
    </PremiumOnly>
  );
}
