import React, { useState } from 'react';
import { Alert, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { FileText, Plus, Share2, X } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { t } from '../../i18n';
import { receiptUri, shareReceipt, type Receipt } from '../../services/receipts';

type Props = {
  receipts: Receipt[];
  onAdd?: () => void;
  onRemove: (id: string) => void;
  /** Smaller tiles, for the rows under each installment. */
  compact?: boolean;
};

/** Thumbnails of a payment's receipts, with an add tile and a remove badge. */
export function ReceiptStrip({ receipts, onAdd, onRemove, compact = false }: Props) {
  const [viewing, setViewing] = useState<Receipt | null>(null);
  const size = compact ? 44 : 64;

  const open = (receipt: Receipt) => {
    if (receipt.kind === 'pdf') void shareReceipt(receipt);
    else setViewing(receipt);
  };

  const confirmRemove = (receipt: Receipt) => {
    Alert.alert(t('receipts.removeTitle'), undefined, [
      { text: t('receipts.cancel'), style: 'cancel' },
      {
        text: t('receipts.remove'),
        style: 'destructive',
        onPress: () => {
          onRemove(receipt.id);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        },
      },
    ]);
  };

  return (
    <View style={styles.row}>
      {receipts.map((receipt) => (
        <View key={receipt.id} style={{ width: size, height: size }}>
          <Pressable
            style={[styles.tile, { width: size, height: size }]}
            onPress={() => open(receipt)}
            accessibilityLabel={t('receipts.open')}
          >
            {receipt.kind === 'image' ? (
              <Image source={{ uri: receiptUri(receipt) }} style={styles.thumb} />
            ) : (
              <View style={styles.pdfTile}>
                <FileText size={compact ? 18 : 22} color={colors.accentDeep} />
                <Text style={styles.pdfText}>PDF</Text>
              </View>
            )}
          </Pressable>
          <Pressable
            style={styles.removeBadge}
            hitSlop={8}
            onPress={() => confirmRemove(receipt)}
            accessibilityLabel={t('receipts.remove')}
          >
            <X size={11} color={colors.white} strokeWidth={3} />
          </Pressable>
        </View>
      ))}

      {onAdd ? (
        <Pressable
          style={[styles.tile, styles.addTile, { width: size, height: size }]}
          onPress={onAdd}
          accessibilityLabel={t('receipts.addTitle')}
        >
          <Plus size={compact ? 18 : 22} color={colors.textSecondary} />
        </Pressable>
      ) : null}

      <ReceiptViewer receipt={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

function ReceiptViewer({ receipt, onClose }: { receipt: Receipt | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={!!receipt}
      animationType="fade"
      presentationStyle="overFullScreen"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.viewer}>
        {receipt ? (
          <Image
            source={{ uri: receiptUri(receipt) }}
            style={[
              styles.viewerImage,
              { marginTop: insets.top + 64, marginBottom: insets.bottom + 84 },
            ]}
            resizeMode="contain"
          />
        ) : null}
        <Pressable
          style={[styles.viewerClose, { top: insets.top + 12 }]}
          hitSlop={10}
          onPress={onClose}
          accessibilityLabel={t('receipts.close')}
        >
          <X size={20} color={colors.white} />
        </Pressable>
        {receipt ? (
          <Pressable
            style={[styles.viewerShare, { bottom: insets.bottom + 20 }]}
            onPress={() => void shareReceipt(receipt)}
          >
            <Share2 size={16} color={colors.textPrimary} />
            <Text style={styles.viewerShareText}>{t('receipts.share')}</Text>
          </Pressable>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 6,
    paddingRight: 6,
  },
  tile: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  pdfTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pdfText: {
    fontFamily: typography.fonts.semibold,
    fontSize: 10,
    color: colors.accentDeep,
  },
  addTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderStyle: 'dashed',
    borderColor: colors.textTertiary,
    backgroundColor: 'transparent',
  },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  viewer: {
    flex: 1,
    backgroundColor: 'rgba(20, 14, 17, 0.96)',
  },
  viewerImage: {
    flex: 1,
    width: '100%',
  },
  viewerClose: {
    position: 'absolute',
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerShare: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  viewerShareText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
  },
});
