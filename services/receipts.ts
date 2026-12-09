import { ActionSheetIOS, Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { t } from '../i18n';

/**
 * A proof of payment (photo or PDF) attached to one payment: a single-payment
 * expense or one installment. The budget lives only on the device, so the file
 * does too, in <documents>/receipts.
 *
 * Only the file NAME is stored, never the full URI: on iOS the app container
 * path changes between installs/updates, so an absolute file:// URI saved today
 * points nowhere after the next update. receiptUri() resolves it at read time.
 */
export type Receipt = {
  id: string;
  file: string;
  kind: 'image' | 'pdf';
  /** Original file name, for PDFs. */
  name: string | null;
  addedAt: number;
};

const DIR_NAME = 'receipts';

const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function receiptsDir(): Directory {
  const dir = new Directory(Paths.document, DIR_NAME);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function receiptUri(receipt: Receipt): string {
  return new File(Paths.document, DIR_NAME, receipt.file).uri;
}

function storeFile(sourceUri: string, kind: Receipt['kind'], name: string | null): Receipt {
  const id = generateId();
  const ext = kind === 'pdf' ? 'pdf' : 'jpg';
  const file = `${id}.${ext}`;
  new File(sourceUri).copy(new File(receiptsDir(), file));
  return { id, file, kind, name, addedAt: Date.now() };
}

// expo-document-picker is native and was added in 1.1.3: required lazily so an
// OTA update running on an older binary just hides the PDF option instead of
// crashing the budget.
function documentPicker(): typeof import('expo-document-picker') | null {
  try {
    return require('expo-document-picker');
  } catch {
    return null;
  }
}

type Source = 'camera' | 'library' | 'file';

async function fromImagePicker(source: 'camera' | 'library'): Promise<Receipt | null> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(t('receipts.permissionTitle'), t('receipts.permissionBody'));
    return null;
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.7,
    allowsEditing: false,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  return storeFile(asset.uri, 'image', null);
}

async function fromDocumentPicker(): Promise<Receipt | null> {
  const picker = documentPicker();
  if (!picker) return null;
  const result = await picker.getDocumentAsync({
    type: ['application/pdf', 'image/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  const isPdf =
    asset.mimeType === 'application/pdf' || asset.name?.toLowerCase().endsWith('.pdf');
  return storeFile(asset.uri, isPdf ? 'pdf' : 'image', asset.name ?? null);
}

async function pickFrom(source: Source): Promise<Receipt | null> {
  try {
    if (source === 'file') return await fromDocumentPicker();
    return await fromImagePicker(source);
  } catch {
    Alert.alert(t('receipts.errorTitle'), t('receipts.errorBody'));
    return null;
  }
}

/** Asks where the receipt comes from (camera, photos, PDF) and stores it. */
export function pickReceipt(): Promise<Receipt | null> {
  const sources: Source[] = documentPicker()
    ? ['camera', 'library', 'file']
    : ['camera', 'library'];
  const labels: Record<Source, string> = {
    camera: t('receipts.camera'),
    library: t('receipts.library'),
    file: t('receipts.file'),
  };

  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: t('receipts.addTitle'),
          options: [...sources.map((s) => labels[s]), t('receipts.cancel')],
          cancelButtonIndex: sources.length,
        },
        (index) => {
          if (index >= sources.length) resolve(null);
          else void pickFrom(sources[index]).then(resolve);
        },
      );
      return;
    }
    // Android shows at most three buttons; tapping outside cancels.
    Alert.alert(
      t('receipts.addTitle'),
      undefined,
      sources.map((s) => ({
        text: labels[s],
        onPress: () => void pickFrom(s).then(resolve),
      })),
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

export async function shareReceipt(receipt: Receipt): Promise<void> {
  try {
    if (!(await Sharing.isAvailableAsync())) return;
    await Sharing.shareAsync(receiptUri(receipt), {
      mimeType: receipt.kind === 'pdf' ? 'application/pdf' : 'image/jpeg',
      UTI: receipt.kind === 'pdf' ? 'com.adobe.pdf' : 'public.jpeg',
    });
  } catch {
    // Share sheet dismissed or unavailable.
  }
}

/**
 * Deletes receipt files no expense points to any more (removed in the editor,
 * expense deleted, or added and then never saved). Runs once at startup, after
 * the budget rehydrates, so a file the editor holds but hasn't saved yet is
 * never touched.
 */
export function pruneOrphanReceipts(referenced: Iterable<string>): void {
  try {
    const keep = new Set(referenced);
    const dir = new Directory(Paths.document, DIR_NAME);
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (entry instanceof File && !keep.has(entry.name)) entry.delete();
    }
  } catch {
    // Best effort.
  }
}
