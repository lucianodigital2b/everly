import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  ImageBackground,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { colors } from '../../constants/colors';
import { TAB_BAR_CLEARANCE } from '../../constants/tabBar';
import { typography } from '../../constants/typography';
import { VIBE_COLORS } from '../../data/weddingVibe';
import {
  themeForColor,
  useInvitationStore,
  type InvitationTheme,
} from '../../zustand/invitation';
import { usePlannerStore } from '../../zustand/planner';
import { saveInvitation } from '../../services/invitation';
import { maybeRequestReview } from '../../services/storeReview';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { Check } from 'lucide-react-native';
import { t } from '../../i18n';

const TEMPLATE_ORDER: InvitationTheme[] = ['ruby', 'rose', 'burgundy', 'ivory'];

const ENVELOPES: Record<InvitationTheme, ImageSourcePropType> = {
  ruby: require('../../assets/invite/env_ruby.jpg') as ImageSourcePropType,
  rose: require('../../assets/invite/env_rose.jpg') as ImageSourcePropType,
  burgundy: require('../../assets/invite/env_burgundy.jpg') as ImageSourcePropType,
  ivory: require('../../assets/invite/env_ivory.jpg') as ImageSourcePropType,
};

// Ruby has a lace envelope with no wax seal.
const SEALS: Record<InvitationTheme, ImageSourcePropType | null> = {
  ruby: null,
  rose: require('../../assets/invite/seal_burgundy.png') as ImageSourcePropType,
  burgundy: require('../../assets/invite/seal_ivory.png') as ImageSourcePropType,
  ivory: require('../../assets/invite/seal_ivory.png') as ImageSourcePropType,
};

const HEROES: Record<InvitationTheme, ImageSourcePropType> = {
  ruby: require('../../assets/invite/hero_ruby.jpg') as ImageSourcePropType,
  rose: require('../../assets/invite/hero_rose.jpg') as ImageSourcePropType,
  burgundy: require('../../assets/invite/hero_burgundy.jpg') as ImageSourcePropType,
  ivory: require('../../assets/invite/hero_ivory.jpg') as ImageSourcePropType,
};

const HERO_TEXT_COLORS: Record<InvitationTheme, string> = {
  ruby: '#FFFFFF',
  rose: '#7A4A3A',
  burgundy: '#6E1F2C',
  ivory: '#7A6440',
};

const MONOGRAM_COLORS: Record<InvitationTheme, string> = {
  ruby: '#E9C98B',
  rose: '#4A0C17',
  burgundy: '#8A7550',
  ivory: '#8A7550',
};

function InvitationScreen() {
  const insets = useSafeAreaInsets();

  const partnerA = usePlannerStore((state) => state.partnerA);
  const partnerB = usePlannerStore((state) => state.partnerB);
  const weddingDate = usePlannerStore((state) => state.weddingDate);
  const dateEstimated = usePlannerStore((state) => state.dateEstimated);
  const colorId = usePlannerStore((state) => state.vibe.color);

  const invitationTheme = useInvitationStore((state) => state.theme);
  const schedule = useInvitationStore((state) => state.schedule);
  const venueName = useInvitationStore((state) => state.venueName);
  const venueAddress = useInvitationStore((state) => state.venueAddress);
  const mapsUrl = useInvitationStore((state) => state.mapsUrl);
  const dressCode = useInvitationStore((state) => state.dressCode);
  const gifts = useInvitationStore((state) => state.gifts);
  const rsvpUrl = useInvitationStore((state) => state.rsvpUrl);

  const setTheme = useInvitationStore((state) => state.setTheme);
  const addScheduleItem = useInvitationStore((state) => state.addScheduleItem);
  const updateScheduleItem = useInvitationStore(
    (state) => state.updateScheduleItem,
  );
  const removeScheduleItem = useInvitationStore(
    (state) => state.removeScheduleItem,
  );
  const setField = useInvitationStore((state) => state.setField);

  const [timePickerIndex, setTimePickerIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // The action bar sits above the tab bar; with the keyboard up it drops to
  // the keyboard's edge instead of floating a tab bar's height above it.
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const [showError, setShowError] = useState(false);

  const previewOpacity = useRef(new Animated.Value(1)).current;

  const colorHex = useMemo(
    () => VIBE_COLORS.find((color) => color.id === colorId)?.hex ?? null,
    [colorId],
  );

  const autoTheme = useMemo(() => themeForColor(colorHex), [colorHex]);
  const selectedTheme = invitationTheme ?? autoTheme;

  useEffect(() => {
    previewOpacity.setValue(0);
    Animated.timing(previewOpacity, {
      toValue: 1,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [previewOpacity, selectedTheme]);

  const trimmedPartnerA = partnerA.trim();
  const trimmedPartnerB = partnerB.trim();
  const hasNames = trimmedPartnerA.length > 0 && trimmedPartnerB.length > 0;

  const firstInitial = trimmedPartnerA.charAt(0).toUpperCase() || 'S';
  const secondInitial = trimmedPartnerB.charAt(0).toUpperCase() || 'D';
  const initials = `${firstInitial}&${secondInitial}`;

  const partnerNames = [trimmedPartnerA, trimmedPartnerB]
    .filter(Boolean)
    .join(' & ');

  const shortDate = useMemo(() => {
    if (!weddingDate || dateEstimated) return null;

    const [year, month, day] = weddingDate.split('-').map(Number);
    if (!year || !month || !day) return null;

    return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${String(year).slice(-2)}`;
  }, [dateEstimated, weddingDate]);

  const handleTemplatePress = (theme: InvitationTheme | null) => {
    void Haptics.selectionAsync();
    setTheme(theme);
  };

  const handleTimePress = (index: number) => {
    void Haptics.selectionAsync();
    setTimePickerIndex(index);
  };

  const handleTimeConfirm = (date: Date) => {
    if (timePickerIndex === null) return;

    const time = `${String(date.getHours()).padStart(2, '0')}:${String(
      date.getMinutes(),
    ).padStart(2, '0')}`;
    const item = schedule[timePickerIndex];

    if (item) updateScheduleItem(item.id, { time });
    setTimePickerIndex(null);
  };

  const handleTimeCancel = () => {
    setTimePickerIndex(null);
  };

  const handleSuggestSchedule = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    addScheduleItem('16:00', t('invitation.suggested.ceremony'));
    addScheduleItem('18:00', t('invitation.suggested.reception'));
    addScheduleItem('21:00', t('invitation.suggested.party'));
  };

  const handleAddScheduleItem = () => {
    void Haptics.selectionAsync();
    addScheduleItem('', '');
  };

  const handlePressLink = async (mode: 'preview' | 'share') => {
    if (saving || !hasNames) return;

    setSaving(true);
    setShowError(false);

    const url = await saveInvitation();
    setSaving(false);

    if (!url) {
      setShowError(true);
      return;
    }

    if (mode === 'preview') {
      void Linking.openURL(url);
    } else {
      void Share.share({
        message: t('invitation.shareMessage', {
          names: partnerNames,
          link: url,
        }),
        url,
      })
        .then((result) => {
          if (result.action === Share.sharedAction) maybeRequestReview('invitation_shared');
        })
        .catch(() => {});
    }
  };

  const themeLabels: Record<InvitationTheme, string> = {
    ruby: t('invitation.themes.ruby'),
    rose: t('invitation.themes.rose'),
    burgundy: t('invitation.themes.burgundy'),
    ivory: t('invitation.themes.ivory'),
  };

  const templateCards = [
    {
      key: 'auto',
      template: null as InvitationTheme | null,
      label: t('invitation.auto'),
      hint: t('invitation.autoHint'),
      image: ENVELOPES[autoTheme],
      seal: SEALS[autoTheme],
    },
    ...TEMPLATE_ORDER.map((theme) => ({
      key: theme,
      template: theme,
      label: themeLabels[theme],
      hint: null,
      image: ENVELOPES[theme],
      seal: SEALS[theme],
    })),
  ];

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.container}>
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <Text style={styles.title}>{t('invitation.title')}</Text>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + 170 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Template selector */}
          <View style={styles.section}>
            <Text style={styles.fieldLabel}>{t('invitation.template')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={144}
              decelerationRate="fast"
              contentContainerStyle={styles.templateRow}
            >
              {templateCards.map((card) => {
                const selected =
                  card.template === null
                    ? invitationTheme === null
                    : invitationTheme === card.template;

                const effectiveTheme = card.template ?? autoTheme;

                return (
                  <Pressable
                    key={card.key}
                    style={[
                      styles.templateCard,
                      selected && styles.templateCardSelected,
                    ]}
                    onPress={() => handleTemplatePress(card.template)}
                  >
                    <ImageBackground
                      source={card.image}
                      style={styles.templateCardImage}
                    >
                      <View style={styles.cardImageContent}>
                        {card.seal ? (
                          <Image
                            source={card.seal}
                            style={styles.seal}
                            resizeMode="contain"
                          />
                        ) : null}
                        <Text
                          style={[
                            styles.initialsText,
                            { color: MONOGRAM_COLORS[effectiveTheme] },
                          ]}
                        >
                          {initials}
                        </Text>
                      </View>
                    </ImageBackground>

                    <View style={styles.templateCardLabelArea}>
                      <Text
                        style={[
                          styles.templateCardLabel,
                          selected && styles.templateCardLabelSelected,
                        ]}
                      >
                        {card.label}
                      </Text>
                      {card.hint ? (
                        <Text style={styles.autoHintText}>{card.hint}</Text>
                      ) : null}
                    </View>

                    {selected ? (
                      <View style={styles.checkBadge}>
                        <Check size={14} color={colors.white} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Hero preview */}
            <View style={styles.previewWrapper}>
              <Animated.View style={[styles.heroPreviewFrame, { opacity: previewOpacity }]}>
                <ImageBackground
                  source={HEROES[selectedTheme]}
                  style={styles.heroPreview}
                  imageStyle={styles.heroPreviewImage}
                >
                  <View style={styles.heroOverlay}>
                    {shortDate ? (
                      <Text
                        style={[
                          styles.heroDate,
                          { color: HERO_TEXT_COLORS[selectedTheme] },
                        ]}
                      >
                        {shortDate}
                      </Text>
                    ) : null}
                    <Text
                      style={[
                        styles.heroNames,
                        { color: HERO_TEXT_COLORS[selectedTheme] },
                      ]}
                    >
                      {trimmedPartnerA || 'Sofia'}
                      {'\n'}&{'\n'}
                      {trimmedPartnerB || 'Daniel'}
                    </Text>
                  </View>
                </ImageBackground>
              </Animated.View>
            </View>
          </View>

          {/* Schedule */}
          <View style={styles.section}>
            <Text style={styles.fieldLabel}>{t('invitation.schedule')}</Text>
            {schedule.length === 0 ? (
              <Pressable
                style={styles.suggestionChip}
                onPress={handleSuggestSchedule}
              >
                <Text style={styles.suggestionChipText}>
                  {t('invitation.suggestSchedule')}
                </Text>
              </Pressable>
            ) : null}

            {schedule.map((item, index) => (
              <View key={item.id} style={styles.scheduleRow}>
                <Pressable
                  style={styles.timeButton}
                  onPress={() => handleTimePress(index)}
                >
                  <Text
                    style={[
                      styles.timeButtonText,
                      !item.time && styles.timeButtonPlaceholder,
                    ]}
                  >
                    {item.time || t('invitation.time')}
                  </Text>
                </Pressable>
                <TextInput
                  style={[styles.input, styles.scheduleLabelInput]}
                  value={item.label}
                  onChangeText={(text) =>
                    updateScheduleItem(item.id, { label: text })
                  }
                  placeholder={t('invitation.schedulePlaceholder')}
                  placeholderTextColor={colors.textTertiary}
                  maxLength={40}
                />
                <Pressable
                  style={styles.removeScheduleButton}
                  onPress={() => removeScheduleItem(item.id)}
                >
                  <Text style={styles.removeScheduleButtonText}>×</Text>
                </Pressable>
              </View>
            ))}

            {schedule.length < 8 ? (
              <Pressable
                style={styles.addItemButton}
                onPress={handleAddScheduleItem}
              >
                <Text style={styles.addItemText}>{t('invitation.addItem')}</Text>
              </Pressable>
            ) : null}
          </View>

          {/* Location */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.fieldLabel}>{t('invitation.location')}</Text>
              <Text style={styles.optionalTag}>{t('invitation.optional')}</Text>
            </View>
            <TextInput
              style={styles.input}
              value={venueName}
              onChangeText={(text) => setField('venueName', text)}
              placeholder={t('invitation.venueName')}
              placeholderTextColor={colors.textTertiary}
              maxLength={80}
            />
            <TextInput
              style={styles.input}
              value={venueAddress}
              onChangeText={(text) => setField('venueAddress', text)}
              placeholder={t('invitation.venueAddress')}
              placeholderTextColor={colors.textTertiary}
              maxLength={160}
            />
            <TextInput
              style={styles.input}
              value={mapsUrl}
              onChangeText={(text) => setField('mapsUrl', text)}
              placeholder={t('invitation.mapsLink')}
              placeholderTextColor={colors.textTertiary}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={500}
            />
            <Text style={styles.helperText}>{t('invitation.mapsHint')}</Text>
          </View>

          {/* Dress code */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.fieldLabel}>{t('invitation.dressCode')}</Text>
              <Text style={styles.optionalTag}>{t('invitation.optional')}</Text>
            </View>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={dressCode}
              onChangeText={(text) => setField('dressCode', text)}
              placeholder={t('invitation.dressCodePlaceholder')}
              placeholderTextColor={colors.textTertiary}
              multiline
              textAlignVertical="top"
              maxLength={200}
            />
          </View>

          {/* Gifts */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.fieldLabel}>{t('invitation.gifts')}</Text>
              <Text style={styles.optionalTag}>{t('invitation.optional')}</Text>
            </View>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={gifts}
              onChangeText={(text) => setField('gifts', text)}
              placeholder={t('invitation.giftsPlaceholder')}
              placeholderTextColor={colors.textTertiary}
              multiline
              textAlignVertical="top"
              maxLength={200}
            />
          </View>

          {/* RSVP link */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.fieldLabel}>{t('invitation.rsvp')}</Text>
              <Text style={styles.optionalTag}>{t('invitation.optional')}</Text>
            </View>
            <TextInput
              style={styles.input}
              value={rsvpUrl}
              onChangeText={(text) => setField('rsvpUrl', text)}
              placeholder={t('invitation.rsvp')}
              placeholderTextColor={colors.textTertiary}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={500}
            />
            <Text style={styles.helperText}>{t('invitation.rsvpHint')}</Text>
          </View>
        </ScrollView>

        <DateTimePickerModal
          isVisible={timePickerIndex !== null}
          mode="time"
          is24Hour
          onConfirm={handleTimeConfirm}
          onCancel={handleTimeCancel}
        />

        <View
          style={[
            styles.bottomBar,
            { paddingBottom: keyboardOpen ? 12 : insets.bottom + TAB_BAR_CLEARANCE + 12 },
          ]}
        >
          {!hasNames ? (
            <Text style={styles.bottomNote}>{t('invitation.needNames')}</Text>
          ) : null}
          {showError && hasNames ? (
            <Text style={styles.errorText}>{t('invitation.error')}</Text>
          ) : null}

          <View style={styles.bottomActions}>
            <Pressable
              style={[
                styles.secondaryButton,
                (!hasNames || saving) && styles.buttonDisabled,
              ]}
              disabled={!hasNames || saving}
              onPress={() => void handlePressLink('preview')}
            >
              {saving ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <Text style={styles.secondaryButtonText}>
                  {t('invitation.preview')}
                </Text>
              )}
            </Pressable>
            <Pressable
              style={[
                styles.primaryButton,
                (!hasNames || saving) && styles.buttonDisabled,
              ]}
              disabled={!hasNames || saving}
              onPress={() => void handlePressLink('share')}
            >
              {saving ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {t('invitation.share')}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: colors.backgroundPrimary,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: colors.backgroundPrimary,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    paddingVertical: 10,
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h3,
    color: colors.textPrimary,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 4,
    gap: 20,
  },
  section: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fieldLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  optionalTag: {
    fontFamily: typography.fonts.medium,
    fontSize: 10,
    color: colors.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  input: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#2E2429',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 3,
  },
  multilineInput: {
    minHeight: 100,
  },
  helperText: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textTertiary,
    marginTop: 4,
  },
  templateRow: {
    gap: 12,
    paddingRight: 20,
  },
  templateCard: {
    width: 132,
    height: 232,
    borderRadius: 18,
    backgroundColor: colors.backgroundSecondary,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
    shadowColor: '#2E2429',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  templateCardSelected: {
    borderColor: colors.accent,
  },
  templateCardImage: {
    height: 168,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardImageContent: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  seal: {
    width: 56,
    height: 56,
  },
  initialsText: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: -10,
    textAlign: 'center',
    fontFamily: typography.fonts.title,
    fontStyle: 'italic',
    fontSize: 16,
    lineHeight: 18,
  },
  templateCardLabelArea: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
    justifyContent: 'center',
  },
  templateCardLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.caption,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  templateCardLabelSelected: {
    color: colors.accentDeep,
  },
  autoHintText: {
    fontFamily: typography.fonts.regular,
    fontSize: 10,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 13,
  },
  checkBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewWrapper: {
    marginTop: 4,
    alignItems: 'center',
  },
  // The 60% lives on the frame: ImageBackground copies its own width to the
  // inner image, so a % width there shrank the picture to 60% of the card.
  heroPreviewFrame: {
    width: '60%',
  },
  heroPreview: {
    width: '100%',
    aspectRatio: 9 / 16,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    shadowColor: '#2E2429',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
  heroPreviewImage: {
    borderRadius: 20,
  },
  heroOverlay: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 28,
    paddingHorizontal: 12,
  },
  heroDate: {
    fontFamily: typography.fonts.regular,
    fontSize: 11,
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  heroNames: {
    fontFamily: typography.fonts.title,
    fontStyle: 'italic',
    fontSize: 22,
    lineHeight: 26,
    textAlign: 'center',
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeButton: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 14,
    minWidth: 76,
    alignItems: 'center',
  },
  timeButtonText: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
  },
  timeButtonPlaceholder: {
    color: colors.textTertiary,
  },
  scheduleLabelInput: {
    flex: 1,
  },
  removeScheduleButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeScheduleButtonText: {
    fontFamily: typography.fonts.semibold,
    fontSize: 20,
    lineHeight: 22,
    color: colors.error,
  },
  addItemButton: {
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 14,
  },
  addItemText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.body,
    color: colors.accentDeep,
  },
  suggestionChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    alignSelf: 'flex-start',
  },
  suggestionChipText: {
    fontFamily: typography.fonts.medium,
    fontSize: typography.sizes.caption,
    color: colors.textPrimary,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.backgroundPrimary,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 8,
  },
  bottomActions: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.accentDeep,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 5,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  primaryButtonText: {
    fontFamily: typography.fonts.bold,
    fontSize: typography.sizes.button,
    color: colors.textPrimary,
  },
  secondaryButtonText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.button,
    color: colors.textPrimary,
  },
  bottomNote: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  errorText: {
    fontFamily: typography.fonts.medium,
    fontSize: typography.sizes.caption,
    color: colors.error,
    textAlign: 'center',
  },
});

export default InvitationScreen;
