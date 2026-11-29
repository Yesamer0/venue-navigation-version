import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  View, 
  Text, 
  ScrollView,
  Image, 
  TouchableOpacity, 
  Linking, 
  TextInput, 
  ActivityIndicator, 
  useWindowDimensions,
  Alert,
  Platform,
} from 'react-native';
import { getFreshLocation } from './deviceLocation';
import { hasPhotoTestAccess } from './photoTestAccess';
import { refreshPresenceTracking } from './presenceTracking';
import { supabase } from './supabase'; 
import { useAuth } from './AuthProvider';
import { styles } from './styles';
import { useFocusEffect } from '@react-navigation/native';
import VenueMoments from './VenueMoments';
import ContentActions from './ContentActions';
import ProfileLink from './ProfileLink';
import MomentFeed from './MomentFeed';
import MenuPhotoImport from './MenuPhotoImport';
import VenueAccountPhotos from './VenueAccountPhotos';
import VenueEvents from './VenueEvents';
import VenueCampaign from './VenueCampaign';
import { getMenuGroup, groupMenuCategories } from './menuGrouping';
import { SafeAreaView } from 'react-native-safe-area-context';
import { palette } from './theme';


// Canlı durum için: bu süre içinde tazelenmemiş bir "buradayım" kaydı artık sayılmaz
const PRESENCE_WINDOW_MINUTES = 30;
const CHECK_IN_RADIUS = 100;   // Giriş mesafesi (metre)

const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371000; // Dünya yarıçapı (metre)

  const toRadians = (degree) => degree * (Math.PI / 180);

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
};

function SectionStatus({ loading, message, onRetry }) {
  const content = <>
    {loading && <ActivityIndicator color={palette.accent} />}
    <Text style={{ color: onRetry ? palette.accentPressed : palette.muted, textAlign: 'center' }}>{message}</Text>
  </>;
  const style = { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 15, padding: 14, marginBottom: 16, alignItems: 'center', gap: 8 };

  return onRetry
    ? <TouchableOpacity accessibilityRole="button" onPress={onRetry} style={style}>{content}</TouchableOpacity>
    : <View accessibilityLiveRegion="polite" style={style}>{content}</View>;
}

export default function DetailsScreen({ route, navigation, guest = false }) {
  const { item, openCampaign, openEventId } = route.params;
  const detailScroll = useRef(null);
  const didReveal = useRef(false);
  const eventOffset = useRef({ section: null, card: null });

  const revealAt = y => {
    if (didReveal.current || !detailScroll.current) return;
    didReveal.current = true;
    requestAnimationFrame(() => detailScroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: false }));
  };

  const revealEvent = part => ({ nativeEvent: { layout } }) => {
    eventOffset.current[part] = layout.y;
    const { section, card } = eventOffset.current;
    if (section !== null && card !== null) revealAt(section + card);
  };
  const publicDemo = route.params.publicDemo === true;
  const readOnly = guest || publicDemo;
  const { profile } = useAuth();
  const isOwner = !readOnly && profile?.is_venue === true && profile.id === item.owner_id;
  const showNotice = (title, message) => {
    if (Platform.OS === 'web') window.alert(message);
    else Alert.alert(title, message);
  };
  const showAccountNotice = (message = 'Bu işlemi yapmak için giriş yapmalısın.') => {
    if (guest) showNotice('Giriş yap', message);
    else showNotice('Deneme Kafesi', 'Bu işlem deneme kafesinin işletme hesabına açıktır.');
  };
  const onRestrictedAction = readOnly ? () => showAccountNotice() : undefined;
  const openProfile = onRestrictedAction || (userId => navigation.push('PublicProfile', { userId }));
  const openChat = () => {
    if (readOnly) {
      showAccountNotice('Sohbete katılmak için giriş yapmalısın.');
      return;
    }
    navigation.navigate('VenueChat', { item });
  };
  const { width: pageWidth } = useWindowDimensions();
  const accountPager = useRef(null);


  const [currentUser, setCurrentUser] = useState(null);
  const [isVenueAccount, setIsVenueAccount] = useState(false);

  // --- Favoriler ---
  const [isFavorite, setIsFavorite] = useState(false);
  const [favoriteId, setFavoriteId] = useState(null);
  const [loadingFavorite, setLoadingFavorite] = useState(false);

  const [activeMainTab, setActiveMainTab] = useState(route.params.initialTab || 'menu');
  useEffect(() => {
    if (activeMainTab === 'menu' || activeMainTab === 'accountphotos') {
      accountPager.current?.scrollTo({ x: activeMainTab === 'menu' ? 0 : pageWidth, animated: true });
    }
  }, [activeMainTab, pageWidth]);
  const [activeMenuGroup, setActiveMenuGroup] = useState('yiyecek');

  // --- Koleksiyonlar ---
  const [collections, setCollections] = useState([]);
  const [showCollections, setShowCollections] = useState(false);
  const [loadingCollections, setLoadingCollections] = useState(false);

  // --- Canlı Durum ---
  const [liveCount, setLiveCount] = useState(0);
  const [loadingLiveCount, setLoadingLiveCount] = useState(true);
  
  const [distanceToVenue, setDistanceToVenue] = useState(null);
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const checkInSubmittingRef = useRef(false);

  
  // --- Yorum / Puanlama ---
  const [userRating, setUserRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewsError, setReviewsError] = useState(false);

  // --- Menü ---
  const [menuItems, setMenuItems] = useState([]);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [menuError, setMenuError] = useState(false);
  const [showAddMenuForm, setShowAddMenuForm] = useState(false);
  const [newMenuName, setNewMenuName] = useState('');
  const [newMenuPrice, setNewMenuPrice] = useState('');
  const [newMenuCategory, setNewMenuCategory] = useState('');
  const [isSubmittingMenu, setIsSubmittingMenu] = useState(false);

  const [editingMenuId, setEditingMenuId] = useState(null);
  const [editMenuName, setEditMenuName] = useState('');
  const [editMenuPrice, setEditMenuPrice] = useState('');
  const [editMenuCategory, setEditMenuCategory] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // --- Fotoğraflar ---
  const [venuePhotos, setVenuePhotos] = useState([]);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [photosError, setPhotosError] = useState(false);

  const [showAddVenuePhotoForm, setShowAddVenuePhotoForm] = useState(false);
  const [newVenuePhotoUrl, setNewVenuePhotoUrl] = useState('');
  const [newVenuePhotoCaption, setNewVenuePhotoCaption] = useState('');
  const [isSubmittingVenuePhoto, setIsSubmittingVenuePhoto] = useState(false);

  const [showAddPhotoForm, setShowAddPhotoForm] = useState(false);
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [newPhotoCaption, setNewPhotoCaption] = useState('');
  const [isSubmittingPhoto, setIsSubmittingPhoto] = useState(false);

  const [editingPhotoId, setEditingPhotoId] = useState(null);
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [editPhotoCaption, setEditPhotoCaption] = useState('');
  const [isSavingPhotoEdit, setIsSavingPhotoEdit] = useState(false);

  useEffect(() => {
    fetchMenuItems();
    fetchReviews();
    fetchVenuePhotos();
    fetchLiveCount();
    if (!readOnly) loadCurrentUser();
    const timer = setInterval(fetchLiveCount, 15000);
    return () => clearInterval(timer);
  }, [item.id, readOnly]);

  const loadCurrentUser = async () => {
    try {
      const { data } = await supabase.auth.getUser();
      const authUser = data?.user;
      if (!authUser) return;

      const { data: profile } = await supabase
        .from('users')
        .select('username,is_venue')
        .eq('id', authUser.id)
        .maybeSingle();

      setCurrentUser({ id: authUser.id, username: profile?.username || 'Gezgin' });
      setIsVenueAccount(profile?.is_venue === true);

      // Kullanıcının bu mekanı daha önce favorileyip favorilemediğini kontrol et
      // Kullanıcının bu mekanı daha önce favorileyip favorilemediğini kontrol et
await fetchFavoriteStatus(authUser.id);
await fetchCollections(authUser.id);
await fetchCheckInStatus(authUser.id);

} catch (err) {
  console.log('Kullanıcı bilgisi alınamadı:', err);
}
};
      
  

  const fetchFavoriteStatus = async (userId) => {
    try {
      const { data, error } = await supabase
        .from('favorites')
        .select('id')
        .eq('user_id', userId)
        .eq('venue_id', item.id)
        .maybeSingle();

      if (error) {
        console.log('Favori kontrol hatası:', error);
        return;
      }

      if (data) {
        setIsFavorite(true);
        setFavoriteId(data.id);
      } else {
        setIsFavorite(false);
        setFavoriteId(null);
      }
    } catch (err) {
      console.log('Favori kontrol hatası:', err);
    }
  };

  const fetchCollections = async (userId) => {
    setLoadingCollections(true);

    try {
      const { data, error } = await supabase
        .from('collections')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        console.log('Koleksiyonlar çekilemedi:', JSON.stringify(error, null, 2));
        return;
      }

      setCollections(data || []);
    } catch (err) {
      console.log('Koleksiyon yükleme hatası:', err);
    } finally {
      setLoadingCollections(false);
    }
  };
  const handleAddToCollection = async (collectionId) => {
  if (!currentUser) {
    alert('Koleksiyona eklemek için giriş yapmalısınız.');
    return;
  }

  try {
    const { error } = await supabase
      .from('collection_venues')
      .insert([
        {
          collection_id: collectionId,
          venue_id: item.id,
        },
      ]);

    if (error) {
      if (error.code === '23505') {
        alert('Bu mekan zaten bu koleksiyonda.');
      } else {
        console.log(
          'Koleksiyona ekleme hatası:',
          JSON.stringify(error, null, 2)
        );

        alert('Mekan koleksiyona eklenemedi.');
      }

      return;
    }

    setShowCollections(false);
    alert('Mekan koleksiyona eklendi.');

  } catch (err) {
    console.log('Koleksiyona ekleme hatası:', err);
  }
};

  const handleToggleFavorite = async () => {
    if (!currentUser) {
      alert('Favorilere eklemek için giriş yapmalısınız.');
      return;
    }

    if (loadingFavorite) return;

    setLoadingFavorite(true);

    try {
      if (isFavorite) {
        // Zaten favorideyse favorilerden çıkar
        const { error } = await supabase
          .from('favorites')
          .delete()
          .eq('id', favoriteId);

        if (error) {
          console.log('Favori silme hatası:', error);
          alert('Favoriden çıkarılırken bir hata oluştu.');
          return;
        }

        setIsFavorite(false);
        setFavoriteId(null);
      } else {
        // Favoride değilse favorilere ekle
        const { data, error } = await supabase
          .from('favorites')
          .insert([
            {
              user_id: currentUser.id,
              venue_id: item.id,
            },
          ])
          .select('id')
          .single();

        if (error) {
          console.log('Favori ekleme hatası:', error);
          alert('Favorilere eklenirken bir hata oluştu.');
          return;
        }

        setIsFavorite(true);
        setFavoriteId(data.id);
      }
    } catch (err) {
      console.log('Favori işlem hatası:', err);
      alert('Bir bağlantı sorunu oluştu.');
    } finally {
      setLoadingFavorite(false);
    }
  };
  // --- GPS tabanlı check-in / check-out ---
  const fetchCheckInStatus = async (userId) => {
    if (!userId) {
      setIsCheckedIn(false);
      return false;
    }
    const cutoff = new Date(
      Date.now() - PRESENCE_WINDOW_MINUTES * 60 * 1000
    ).toISOString();
    try {
      const { data, error } = await supabase
        .from('venue_presence')
        .select('user_id')
        .eq('venue_id', item.id)
        .eq('user_id', userId)
        .gte('last_seen_at', cutoff)
        .maybeSingle();
      if (error) {
        console.log('Check-in durum hatası:', error);
        return false;
      }
      setIsCheckedIn(Boolean(data));
      return Boolean(data);
    } catch (error) {
      console.log('Check-in durum bağlantı hatası:', error);
      return false;
    }
  };

  const fetchLiveCount = async () => {
    setLoadingLiveCount(true);
    try {
      const { data, error } = await supabase.rpc('get_public_venue_live_count', { p_venue_id: String(item.id) });
      if (error) throw error;
      setLiveCount(Number(data) || 0);
    } catch (error) {
      console.log('Canlı durum bağlantı hatası:', error);
    } finally {
      setLoadingLiveCount(false);
    }
  };

  const checkVenueDistance = async () => {
    setCheckingLocation(true);
    try {
      const venueLat = Number(item.latitude);
      const venueLon = Number(item.longitude);
      if (
        item.latitude == null || item.longitude == null ||
        !Number.isFinite(venueLat) || !Number.isFinite(venueLon) ||
        (venueLat === 0 && venueLon === 0)
      ) {
        alert('Mekanın koordinatları geçersiz.');
        return null;
      }
      const location = await getFreshLocation();
      const { latitude, longitude, accuracy } = location.coords;
      if (accuracy == null || accuracy > 50) {
        alert('GPS doğruluğu yetersiz. Açık alanda tekrar deneyin.');
        return null;
      }
      const distance = calculateDistance(latitude, longitude, venueLat, venueLon);
      setDistanceToVenue(distance);
      return { distance, accuracy, latitude, longitude };
    } catch (error) {
      console.log('Konum kontrol hatası:', error);
      alert('Konum alınamadı.');
      return null;
    } finally {
      setCheckingLocation(false);
    }
  };

  const handleCheckIn = async () => {
    if (!currentUser) {
      alert('Check-in yapmak için giriş yapmalısınız.');
      return;
    }
    if (checkInSubmittingRef.current || checkingLocation || isCheckedIn) return;
    checkInSubmittingRef.current = true;
    try {
      const testAccess = await hasPhotoTestAccess(item.id);
      const position = testAccess ? { distance: 0, accuracy: 0 } : await checkVenueDistance();
      if (!position) return;
      if (position.distance + position.accuracy > CHECK_IN_RADIUS) {
        alert(`Mekana yaklaşık ${Math.round(position.distance)} metre uzaktasınız. ` +
          'GPS hata payıyla birlikte en fazla 100 metre yakınında olmalısınız.');
        return;
      }
      const { error } = await supabase.rpc('check_in_venue', {
        p_venue_id: item.id,
        p_latitude: position.latitude ?? null,
        p_longitude: position.longitude ?? null,
        p_accuracy: position.accuracy,
        p_photo_test: testAccess,
      });
      if (error) {
        console.log('Check-in hatası:', error);
        alert('Check-in yapılamadı: ' + error.message);
        return;
      }
      setIsCheckedIn(true);
      refreshPresenceTracking();
      await fetchLiveCount();
      alert(testAccess ? 'Süreli test check-in tamam. Fotoğraf paylaşabilirsin.' : 'Check-in başarılı! Mekandasınız.');
    } catch (error) {
      console.log('Check-in hatası:', error);
      alert('Bir bağlantı sorunu oluştu.');
    } finally {
      checkInSubmittingRef.current = false;
    }
  };

  // Navigation only refreshes presentation; the root owns foreground GPS tracking.
  useFocusEffect(useCallback(() => {
    let active = true;
    const refresh = async () => {
      if (!active) return;
      await fetchLiveCount();
      if (readOnly) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (active && user) await fetchCheckInStatus(user.id);
    };
    void refresh().catch(() => {});
    const timer = setInterval(() => { void refresh().catch(() => {}); }, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [item.id, readOnly]));

  const fetchMenuItems = async () => {
    setLoadingMenu(true);
    setMenuError(false);
    const { data, error } = await supabase
      .from('menu_items')
      .select('id,name,description,price,category,menu_group')
      .eq('venue_id', item.id)
      .order('category', { ascending: true });

    if (error) {
      setMenuError(true);
      setLoadingMenu(false);
      return false;
    } else {
      setMenuItems(data || []);
      if (data?.length) setActiveMenuGroup(current => data.some(m => getMenuGroup(m.category, m.name, m.menu_group) === current) ? current : getMenuGroup(data[0].category, data[0].name, data[0].menu_group));
    }
    setLoadingMenu(false);
  };

  const fetchReviews = async () => {
    setLoadingReviews(true);
    setReviewsError(false);
    try {
      const { data, error } = await supabase.from('reviews').select('*')
        .eq('venue_id', item.id).order('created_at', { ascending: false });
      if (error) throw error;
      setReviews(data || []);
    } catch {
      setReviewsError(true);
    } finally {
      setLoadingReviews(false);
    }
  };

  const fetchVenuePhotos = async () => {
    setLoadingPhotos(true);
    setPhotosError(false);
    try {
      const { data, error } = await supabase.from('venue_photos').select('*')
        .eq('venue_id', item.id).order('created_at', { ascending: false });
      if (error) throw error;
      setVenuePhotos(data || []);
    } catch {
      setPhotosError(true);
    } finally {
      setLoadingPhotos(false);
    }
  };

  const officialPhotos = venuePhotos.filter(
  (p) => p.type === 'venue' || p.type === 'gallery'
);

const taggedPhotos = venuePhotos.filter(
  (p) => p.type === 'tag'
);

  const itemsInActiveGroup = menuItems.filter(
    (m) => getMenuGroup(m.category, m.name, m.menu_group) === activeMenuGroup
  );
  const groupedByCategory = groupMenuCategories(itemsInActiveGroup);

  const handleSendReview = async () => {
    if (userRating === 0) {
      alert("Lütfen önce bir puan seçin! ⭐");
      return;
    }
    if (!currentUser) {
      alert("Yorum yapabilmek için giriş yapmalısınız.");
      return;
    }

    setIsSubmittingReview(true);
    try {
      const { error } = await supabase
        .from('reviews')
        .insert([{
          venue_id: item.id,
          user_id: currentUser.id,
          rating: userRating,
          comment: comment,
          user_name: currentUser.username
        }]);

      if (error) {
        alert("Hata: " + error.message);
      } else {
        alert("Başarılı! 🌸 Yorumunuz ve puanınız kaydedildi.");
        setComment('');
        setUserRating(0);
        fetchReviews();
      }
    } catch (err) {
      alert("Bir bağlantı sorunu oluştu.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleAddMenuItem = async () => {
    if (!isOwner) return;
    if (!newMenuName.trim()) {
      alert("Ürün adı boş olamaz.");
      return;
    }

    setIsSubmittingMenu(true);
    try {
      const { error } = await supabase
        .from('menu_items')
        .insert([{
          venue_id: item.id,
          name: newMenuName.trim(),
          price: newMenuPrice ? parseFloat(newMenuPrice.replace(',', '.')) : null,
          category: newMenuCategory.trim() || null,
        }]);

      if (error) {
        alert(error.code === '23505' ? 'Bu ürün zaten menüde var. Mevcut ürünün fiyatını düzenleyebilirsin.' : 'Menü Hatası: ' + error.message);
      } else {
        setNewMenuName('');
        setNewMenuPrice('');
        setNewMenuCategory('');
        setShowAddMenuForm(false);
        fetchMenuItems();
      }
    } catch (err) {
      alert("Bir bağlantı sorunu oluştu.");
    } finally {
      setIsSubmittingMenu(false);
    }
  };

  const startEditMenuItem = (menuItem) => {
    if (!isOwner) return;
    setEditingMenuId(menuItem.id);
    setEditMenuName(menuItem.name || '');
    setEditMenuPrice(menuItem.price != null ? String(menuItem.price) : '');
    setEditMenuCategory(menuItem.category || '');
  };

  const cancelEditMenuItem = () => {
    setEditingMenuId(null);
    setEditMenuName('');
    setEditMenuPrice('');
    setEditMenuCategory('');
  };

  const handleSaveEditMenuItem = async () => {
    if (!isOwner) return;
    if (!editMenuName.trim()) {
      alert('Ürün adı boş olamaz.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const { error } = await supabase
        .from('menu_items')
        .update({
          name: editMenuName.trim(),
          price: editMenuPrice ? parseFloat(editMenuPrice.replace(',', '.')) : null,
          category: editMenuCategory.trim() || null,
          menu_group: null,
        })
        .eq('id', editingMenuId);

      if (error) {
        alert(error.code === '23505' ? 'Bu isim ve boyutta başka bir ürün zaten var.' : 'Güncelleme Hatası: ' + error.message);
      } else {
        cancelEditMenuItem();
        fetchMenuItems();
      }
    } catch (err) {
      alert('Bir bağlantı sorunu oluştu.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteMenuItem = async (menuItemId) => {
    if (!isOwner) return;
    try {
      const { error } = await supabase
        .from('menu_items')
        .delete()
        .eq('id', menuItemId);

      if (error) {
        alert('Silme Hatası: ' + error.message);
      } else {
        fetchMenuItems();
      }
    } catch (err) {
      alert('Bir bağlantı sorunu oluştu.');
    }
  };

  const handleAddVenuePhoto = async () => {
    if (!newVenuePhotoUrl.trim()) {
      alert("Fotoğraf linki boş olamaz.");
      return;
    }
    if (!currentUser) {
      alert("Fotoğraf eklemek için giriş yapmalısınız.");
      return;
    }

    setIsSubmittingVenuePhoto(true);
    try {
      const { error } = await supabase
        .from('venue_photos')
        .insert([{
          venue_id: item.id,
          user_id: currentUser.id,
          image_url: newVenuePhotoUrl.trim(),
          caption: newVenuePhotoCaption.trim() || null,
          type: 'venue',
        }]);

      if (error) {
        alert("Fotoğraf Hatası: " + error.message);
      } else {
        setNewVenuePhotoUrl('');
        setNewVenuePhotoCaption('');
        setShowAddVenuePhotoForm(false);
        fetchVenuePhotos();
      }
    } catch (err) {
      alert("Bir bağlantı sorunu oluştu.");
    } finally {
      setIsSubmittingVenuePhoto(false);
    }
  };

  const handleAddPhoto = async () => {
    if (!newPhotoUrl.trim()) {
      alert("Fotoğraf linki boş olamaz.");
      return;
    }
    if (!currentUser) {
      alert("Fotoğraf eklemek için giriş yapmalısınız.");
      return;
    }

    setIsSubmittingPhoto(true);
    try {
      const { error } = await supabase
        .from('venue_photos')
        .insert([{
          venue_id: item.id,
          user_id: currentUser.id,
          image_url: newPhotoUrl.trim(),
          caption: newPhotoCaption.trim() || null,
          type: 'tag',
        }]);

      if (error) {
        alert("Fotoğraf Hatası: " + error.message);
      } else {
        setNewPhotoUrl('');
        setNewPhotoCaption('');
        setShowAddPhotoForm(false);
        fetchVenuePhotos();
      }
    } catch (err) {
      alert("Bir bağlantı sorunu oluştu.");
    } finally {
      setIsSubmittingPhoto(false);
    }
  };

  const startEditPhoto = (photo) => {
    setEditingPhotoId(photo.id);
    setEditPhotoUrl(photo.image_url || '');
    setEditPhotoCaption(photo.caption || '');
  };

  const cancelEditPhoto = () => {
    setEditingPhotoId(null);
    setEditPhotoUrl('');
    setEditPhotoCaption('');
  };

  const handleSaveEditPhoto = async () => {
    if (!editPhotoUrl.trim()) {
      alert('Fotoğraf linki boş olamaz.');
      return;
    }

    setIsSavingPhotoEdit(true);
    try {
      const { error } = await supabase
        .from('venue_photos')
        .update({
          image_url: editPhotoUrl.trim(),
          caption: editPhotoCaption.trim() || null,
        })
        .eq('id', editingPhotoId);

      if (error) {
        alert(error.code === '23505' ? 'Bu isim ve boyutta başka bir ürün zaten var.' : 'Güncelleme Hatası: ' + error.message);
      } else {
        cancelEditPhoto();
        fetchVenuePhotos();
      }
    } catch (err) {
      alert('Bir bağlantı sorunu oluştu.');
    } finally {
      setIsSavingPhotoEdit(false);
    }
  };

  const handleDeletePhoto = async (photoId) => {
  try {
    if (!photoId) {
      alert('Fotoğraf ID bulunamadı.');
      return;
    }

    console.log('Silinecek fotoğraf ID:', photoId);

    // Önce fotoğrafın bilgilerini veritabanından al
    const { data: photo, error: fetchError } = await supabase
      .from('venue_photos')
      .select('*')
      .eq('id', photoId)
      .single();

    if (fetchError) {
      console.log('Fotoğraf bilgisi alma hatası:', fetchError);
      alert('Fotoğraf bilgisi alınamadı.');
      return;
    }

    // Eğer Storage'a yüklediğimiz gallery fotoğrafıysa
    // gerçek dosyayı da Storage'dan sil
    if (photo.type === 'gallery' && photo.image_url) {
      const marker = '/venue-images/';
      const markerIndex = photo.image_url.indexOf(marker);

      if (markerIndex !== -1) {
        const filePath = decodeURIComponent(
          photo.image_url.substring(markerIndex + marker.length)
        );

        console.log('Storage dosya yolu:', filePath);

        const { error: storageError } = await supabase.storage
          .from('venue-images')
          .remove([filePath]);

        if (storageError) {
          console.log('Storage silme hatası:', storageError);
          alert('Fotoğraf Storage alanından silinemedi.');
          return;
        }
      }
    }

    // venue_photos tablosundaki kaydı sil
    const { error: deleteError } = await supabase
      .from('venue_photos')
      .delete()
      .eq('id', photoId);

    if (deleteError) {
      console.log('Fotoğraf silme hatası:', deleteError);
      alert('Silme Hatası: ' + deleteError.message);
      return;
    }

    // Ekranı yenile
    await fetchVenuePhotos();

    alert('Fotoğraf başarıyla silindi.');

  } catch (err) {
    console.log('Fotoğraf silme hatası:', err);
    alert('Bir bağlantı sorunu oluştu.');
  }
};

  const renderMenuItemRow = (menuItem) => {
    const isEditingThis = editingMenuId === menuItem.id;

    if (isEditingThis) {
      return (
        <View
          key={menuItem.id}
          style={{ backgroundColor: '#FFF5F7', borderRadius: 12, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
        >
          <TextInput
            style={{ backgroundColor: '#fff', borderRadius: 8, padding: 8, marginBottom: 8, borderWidth: 1, borderColor: '#F9A8D4' }}
            placeholder="Ürün adı"
            value={editMenuName}
            onChangeText={setEditMenuName}
          />
          <TextInput
            style={{ backgroundColor: '#fff', borderRadius: 8, padding: 8, marginBottom: 8, borderWidth: 1, borderColor: '#F9A8D4' }}
            placeholder="Fiyat"
            keyboardType="numeric"
            value={editMenuPrice}
            onChangeText={setEditMenuPrice}
          />
          <TextInput
            style={{ backgroundColor: '#fff', borderRadius: 8, padding: 8, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
            placeholder="Kategori"
            value={editMenuCategory}
            onChangeText={setEditMenuCategory}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              style={{ flex: 1, backgroundColor: palette.accent, borderRadius: 8, paddingVertical: 10, alignItems: 'center', opacity: isSavingEdit ? 0.6 : 1 }}
              onPress={handleSaveEditMenuItem}
              disabled={isSavingEdit}
            >
              {isSavingEdit ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontWeight: 'bold' }}>Kaydet</Text>}
            </TouchableOpacity>
            <TouchableOpacity
              style={{ flex: 1, backgroundColor: '#E5E7EB', borderRadius: 8, paddingVertical: 10, alignItems: 'center' }}
              onPress={cancelEditMenuItem}
            >
              <Text style={{ color: '#374151', fontWeight: 'bold' }}>İptal</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    return (
      <View
        key={menuItem.id}
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F3D9E4' }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: '#333' }}>{menuItem.name}</Text>
          {menuItem.description ? (
            <Text style={{ fontSize: 12, color: '#777', marginTop: 2 }}>{menuItem.description}</Text>
          ) : null}
        </View>

        {menuItem.price != null && (
          <Text style={{ fontSize: 15, fontWeight: 'bold', color: palette.accent, marginRight: isOwner ? 12 : 0 }}>
            {menuItem.price} ₺
          </Text>
        )}

        {isOwner && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity onPress={() => startEditMenuItem(menuItem)}>
              <Text style={{ color: '#4B5563', fontWeight: '600', fontSize: 12 }}>Düzenle</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleDeleteMenuItem(menuItem.id)}>
              <Text style={{ color: '#EF4444', fontWeight: '600', fontSize: 12 }}>Sil</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  const menuContent = (
    <View style={{ width: pageWidth, paddingHorizontal: 20 }}>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 15 }}>
        {item.has_wifi && (
          <View style={{ backgroundColor: '#F0F9FF', padding: 8, borderRadius: 12, borderWidth: 1, borderColor: '#BAE6FD' }}>
            <Text style={{ color: '#0369A1', fontWeight: 'bold', fontSize: 12 }}>📶 Wi-Fi</Text>
          </View>
        )}
        {item.is_outdoor && (
          <View style={{ backgroundColor: '#F0FDF4', padding: 8, borderRadius: 12, borderWidth: 1, borderColor: '#BBF7D0' }}>
            <Text style={{ color: '#15803D', fontWeight: 'bold', fontSize: 12 }}>🌳 Açık Alan</Text>
          </View>
        )}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <Text style={{ fontSize: 19, fontWeight: 'bold', color: '#333' }}>Menü 🍽️</Text>
        {isOwner && (
          <TouchableOpacity onPress={() => setShowAddMenuForm(!showAddMenuForm)}>
            <Text style={{ color: palette.accent, fontWeight: 'bold' }}>
              {showAddMenuForm ? 'İptal' : '+ Ürün Ekle'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 15 }}>
        {[
          { key: 'yiyecek', label: '🍰 Yiyecek' },
          { key: 'icecek', label: '☕ İçecek' },
          { key: 'diger', label: '📦 Diğer' },
        ].map((tab) => (
          <TouchableOpacity
            key={tab.key}
            onPress={() => setActiveMenuGroup(tab.key)}
            style={{
              paddingVertical: 7,
              paddingHorizontal: 14,
              borderRadius: 16,
              backgroundColor: activeMenuGroup === tab.key ? '#FFF0F5' : '#FAFAFA',
              borderWidth: 1,
              borderColor: activeMenuGroup === tab.key ? '#FF69B4' : '#EEEEEE',
            }}
          >
            <Text style={{ color: activeMenuGroup === tab.key ? '#DB7093' : '#888', fontWeight: '600', fontSize: 13 }}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isOwner && showAddMenuForm && (
        <View style={{ backgroundColor: '#FFF5F7', borderRadius: 16, padding: 15, marginBottom: 15, borderWidth: 1, borderColor: '#FCE7F3' }}>
          <TextInput
            style={{ backgroundColor: '#fff', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
            placeholder="Ürün adı (örn: Latte)"
            value={newMenuName}
            onChangeText={setNewMenuName}
          />
          <TextInput
            style={{ backgroundColor: '#fff', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
            placeholder="Fiyat (örn: 120)"
            keyboardType="numeric"
            value={newMenuPrice}
            onChangeText={setNewMenuPrice}
          />
          <TextInput
            style={{ backgroundColor: '#fff', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
            placeholder="Kategori (örn: Sıcak Kahveler)"
            value={newMenuCategory}
            onChangeText={setNewMenuCategory}
          />
          <TouchableOpacity
            style={[styles.allButton, { opacity: isSubmittingMenu ? 0.6 : 1, alignItems: 'center' }]}
            onPress={handleAddMenuItem}
            disabled={isSubmittingMenu}
          >
            {isSubmittingMenu ? <ActivityIndicator color="#fff" /> : <Text style={styles.allButtonText}>Menüye Ekle</Text>}
          </TouchableOpacity>
        </View>
      )}

      {loadingMenu ? (
        <SectionStatus loading message="Menü yükleniyor…" />
      ) : menuError ? (
        <SectionStatus message="Menü yüklenemedi. Yeniden dene." onRetry={fetchMenuItems} />
      ) : Object.keys(groupedByCategory).length === 0 ? (
        <SectionStatus message="Bu bölümde henüz ürün yok." />
      ) : (
        <View style={{ marginBottom: 20 }}>
          {Object.keys(groupedByCategory).sort().map((categoryName) => (
            <View key={categoryName} style={{ marginBottom: 18 }}>
              <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#DB7093', marginBottom: 6, textTransform: 'uppercase' }}>
                {categoryName}
              </Text>
              {groupedByCategory[categoryName].map((menuItem) => renderMenuItemRow(menuItem))}
            </View>
          ))}
        </View>
      )}

    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: palette.canvas }}>
    <ScrollView ref={detailScroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 36 }}>
      {/* ===== ÜST KISIM ===== */}
      <View>
        <View style={{ height: item.image_url ? 216 : 106, backgroundColor: palette.roseTint, marginHorizontal: 16, marginTop: 8, borderRadius: 22, overflow: 'hidden' }}>
          {!!item.image_url && <Image source={{ uri: item.image_url }} style={{ width: '100%', height: '100%' }} />}
        </View>

        {/* Geri butonu */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Geri"
          onPress={() => navigation.goBack()}
          style={{
            position: 'absolute', top: 18, left: 26,
            width: 38, height: 38, borderRadius: 19,
            backgroundColor: palette.accentPressed,
            justifyContent: 'center', alignItems: 'center',
          }}
        >
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>‹</Text>
        </TouchableOpacity>

        {/* Favori butonu */}
        <TouchableOpacity
          onPress={onRestrictedAction || handleToggleFavorite}
          disabled={loadingFavorite}
          style={{
            position: 'absolute',
            top: 15,
            right: 15,
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: palette.accentPressed,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          {loadingFavorite ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text
              style={{
                color: isFavorite ? '#FF69B4' : '#fff',
                fontSize: 23,
                fontWeight: 'bold',
              }}
            >
              {isFavorite ? '♥' : '♡'}
            </Text>
          )}
        </TouchableOpacity>

        {/* 📁 Koleksiyona Kaydet Butonu */}
        <TouchableOpacity
          onPress={onRestrictedAction || (() => setShowCollections(!showCollections))}
          style={{
            position: 'absolute',
            top: 60,
            right: 15,
            backgroundColor: palette.accentPressed,
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: 18,
          }}
        >
          <Text
            style={{
              color: '#fff',
              fontSize: 12,
              fontWeight: '600',
            }}
          >
            📁 Koleksiyona Kaydet
          </Text>
        </TouchableOpacity>

        {/* 📁 Açılan Koleksiyon Listesi */}
        {showCollections && (
          <View
            style={{
              position: 'absolute',
              top: 105,
              right: 15,
              width: 190,
              backgroundColor: '#fff',
              borderRadius: 12,
              padding: 10,
              zIndex: 20,
              elevation: 5,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: 'bold',
                color: '#DB7093',
                marginBottom: 8,
              }}
            >
              Koleksiyon Seç
            </Text>

            {loadingCollections ? (
              <ActivityIndicator size="small" color="#FF69B4" />
            ) : collections.length === 0 ? (
              <Text style={{ fontSize: 12, color: '#999' }}>
                Henüz koleksiyonun yok.
              </Text>
            ) : (
              collections.map((collection) => (
                <TouchableOpacity
                  key={collection.id}
                  onPress={() => handleAddToCollection(collection.id)}
                  style={{
                    backgroundColor: '#FFF0F5',
                    paddingVertical: 9,
                    paddingHorizontal: 10,
                    borderRadius: 8,
                    marginBottom: 6,
                  }}
                >
                  <Text
                    style={{
                      color: '#DB7093',
                      fontSize: 12,
                      fontWeight: '600',
                    }}
                  >
                    📁 {collection.name}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}
      </View>

      {/* ===== BAŞLIK BÖLÜMÜ ===== */}
      <View style={{ marginHorizontal: 16, marginTop: 12, marginBottom: 16, padding: 16, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={{ fontSize: 25, fontWeight: '800', color: palette.ink }}>{item.name}</Text>
            {!!item.category && <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 12, marginTop: 3 }}>{item.category}</Text>}
            {!!item.location && <Text style={{ color: '#666', fontSize: 13 }}>{item.location}</Text>}
            {!!item.description && <Text style={{ color: '#666', marginTop: 6 }}>{item.description}</Text>}

            {/* Canlı Durum Göstergesi */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
              {loadingLiveCount ? (
                <ActivityIndicator size="small" color="#999" />
              ) : liveCount > 0 ? (
                <>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#22C55E', marginRight: 6 }} />
                  <Text style={{ color: '#15803D', fontWeight: '600', fontSize: 12 }}>
                    Şu an {liveCount} kişi burada
                  </Text>
                </>
              ) : (
                <Text style={{ color: '#999', fontSize: 12 }}>Şu an kimse check-in yapmamış</Text>
              )}
            </View>
            <TouchableOpacity
  onPress={onRestrictedAction || handleCheckIn}
  disabled={checkingLocation || isCheckedIn}
  style={{
    backgroundColor: palette.accent,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginTop: 10,
    alignItems: 'center',
    opacity: checkingLocation ? 0.6 : 1,
  }}
>
  {checkingLocation ? (
    <ActivityIndicator color="#fff" size="small" />
  ) : (
    <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>
  {isCheckedIn ? '🟢 Mekandasın' : '📍 Buradayım — Check-in'}
</Text>
  )}
</TouchableOpacity>
          </View>
          <TouchableOpacity
            style={{ backgroundColor: '#4B5563', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10 }}
            onPress={() => {
              if (publicDemo) {
                showNotice('Deneme Kafesi', 'Deneme kafesi için yol tarifi bulunmuyor.');
                return;
              }
              const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.name + ' ' + item.location)}`;
              Linking.openURL(mapUrl);
            }}
          >
            <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 12 }}>Yol Tarifi 📍</Text>
          </TouchableOpacity>
        </View>
        <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
          <TouchableOpacity accessibilityRole="button" onPress={openChat} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 14, backgroundColor: palette.blush }}><Text style={{ fontWeight: '700', color: palette.accentPressed }}>Sohbet 💬</Text></TouchableOpacity>
        </View>
      </View>

      <View style={{ paddingHorizontal: 16 }} onLayout={openCampaign ? event => revealAt(event.nativeEvent.layout.y) : undefined}>
        <VenueCampaign key={`campaign-${item.id}`} venueId={item.id} ownerPreview={isOwner} initiallyExpanded={openCampaign} />
        {isOwner && <MenuPhotoImport key={`menu-import-${item.id}`} venueId={item.id} canManage onImported={fetchMenuItems} />}
      </View>
      <View style={{ paddingHorizontal: 16 }} onLayout={openEventId ? revealEvent('section') : undefined}>
        <VenueEvents venueId={item.id} isOwner={isOwner} onRestrictedAction={guest ? onRestrictedAction : undefined} featuredEvent={openEventId} onFeaturedLayout={openEventId ? revealEvent('card') : undefined} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 16 }}>
        {[['menu', 'Menü'], ['accountphotos', 'Fotoğraflar'], ['photos', 'Ziyaretçiler'], ['reviews', 'Yorumlar']].map(([key, label]) => (
          <TouchableOpacity key={key} accessibilityRole="tab" accessibilityState={{ selected: activeMainTab === key }} onPress={() => setActiveMainTab(key)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: activeMainTab === key ? palette.roseTint : palette.surface }}>
            <Text style={{ fontWeight: '700', color: activeMainTab === key ? palette.accentPressed : palette.muted }}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* ===== İÇERİK ===== */}
      {activeMainTab === 'photos' && <MomentFeed venueId={item.id} navigation={navigation} layout="grid" isVenueOwner={isOwner} onRestrictedAction={onRestrictedAction} />}
      {activeMainTab === 'photos' ? null : (activeMainTab === 'menu' || activeMainTab === 'accountphotos') ? (
        <ScrollView ref={accountPager} scrollEnabled={activeMainTab === 'menu'} keyboardShouldPersistTaps="handled" horizontal pagingEnabled directionalLockEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: activeMainTab === 'accountphotos' ? pageWidth : 0, y: 0 }} onMomentumScrollEnd={event => setActiveMainTab(Math.round(event.nativeEvent.contentOffset.x / pageWidth) === 0 ? 'menu' : 'accountphotos')}>
        {menuContent}
        <View style={{ width: pageWidth }}><VenueAccountPhotos venue={item} onOpenProfile={openProfile} isOwner={isOwner} active={activeMainTab === 'accountphotos'} legacyPhotos={officialPhotos} onDeleteLegacy={handleDeletePhoto} onBlockAuthor={fetchVenuePhotos} />
          {activeMainTab === 'accountphotos' && (
            <VenueMoments venue={item} isCheckedIn={isCheckedIn} navigation={navigation} canPublish={!isVenueAccount} showFeed feedLayout="gallery" onRestrictedAction={onRestrictedAction} onShowPhotos={() => setActiveMainTab('accountphotos')} />
          )}
        </View>
        </ScrollView>
      ) : (
        <View style={{ paddingHorizontal: 20 }}>

          <View style={{ backgroundColor: '#FFF5F7', padding: 20, borderRadius: 20, marginBottom: 20, marginTop: 10, borderWidth: 1, borderColor: '#FCE7F3' }}>
            <Text style={{ textAlign: 'center', marginBottom: 10, fontWeight: 'bold', color: '#D8A7B1' }}>Deneyimini Puanla ✨</Text>

            <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 15 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity key={star} onPress={() => setUserRating(star)}>
                  <Text style={{ fontSize: 35, color: star <= userRating ? '#FFD700' : '#D3D3D3', marginHorizontal: 5 }}>
                    {star <= userRating ? '★' : '☆'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={{
                backgroundColor: '#fff', borderWidth: 1, borderColor: '#F9A8D4', borderRadius: 15,
                padding: 15, height: 100, textAlignVertical: 'top', fontSize: 16
              }}
              placeholder="Mekan hakkında ne düşünüyorsun? 🌸"
              multiline
              value={comment}
              onChangeText={setComment}
            />

            <TouchableOpacity 
              style={[styles.allButton, { marginTop: 15, opacity: isSubmittingReview ? 0.6 : 1, alignItems: 'center', justifyContent: 'center' }]}
              onPress={onRestrictedAction || handleSendReview}
              disabled={isSubmittingReview}
            >
              {isSubmittingReview ? <ActivityIndicator color="#fff" /> : <Text style={styles.allButtonText}>Yorumu Gönder</Text>}
            </TouchableOpacity>
          </View>

          <Text style={{ fontSize: 19, fontWeight: 'bold', color: '#333', marginBottom: 12 }}>Yorumlar 💬</Text>
          {loadingReviews ? (
            <SectionStatus loading message="Yorumlar yükleniyor…" />
          ) : reviewsError ? (
            <SectionStatus message="Yorumlar yüklenemedi. Yeniden dene." onRetry={fetchReviews} />
          ) : reviews.length === 0 ? (
            <SectionStatus message="Henüz yorum yapılmamış." />
          ) : (
            <View style={{ marginBottom: 20 }}>
              {reviews.map((review) => (
                <View
                  key={review.id}
                  style={{ backgroundColor: '#FAFAFA', borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#EEEEEE' }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                    <ProfileLink userId={review.user_id} label={review.user_name || 'Gezgin'}
                      onOpen={openProfile} style={{ fontWeight: 'bold', color: '#9B1B4D' }} />
                    <Text style={{ color: '#FFD700' }}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</Text>
                  </View>
                  {review.comment ? <Text style={{ color: '#555', fontSize: 14 }}>{review.comment}</Text> : null}
                  <ContentActions kind="review" contentId={review.id} userId={review.user_id} onBlocked={() => {
                    setReviews(current => current.filter(row => row.user_id !== review.user_id));
                    fetchReviews();
                  }} />
                </View>
              ))}
            </View>
          )}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={{ fontSize: 19, fontWeight: 'bold', color: '#333' }}>Etiketleyenler 🏷️</Text>
            <TouchableOpacity onPress={onRestrictedAction || (() => setShowAddPhotoForm(!showAddPhotoForm))}>
              <Text style={{ color: palette.accent, fontWeight: 'bold' }}>
                {showAddPhotoForm ? 'İptal' : '+ Fotoğraf Ekle'}
              </Text>
            </TouchableOpacity>
          </View>

          {!readOnly && showAddPhotoForm && (
            <View style={{ backgroundColor: '#FFF5F7', borderRadius: 16, padding: 15, marginBottom: 15, borderWidth: 1, borderColor: '#FCE7F3' }}>
              <TextInput
                style={{ backgroundColor: '#fff', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
                placeholder="Fotoğraf linki (URL)"
                autoCapitalize="none"
                value={newPhotoUrl}
                onChangeText={setNewPhotoUrl}
              />
              <TextInput
                style={{ backgroundColor: '#fff', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
                placeholder="Açıklama (opsiyonel)"
                value={newPhotoCaption}
                onChangeText={setNewPhotoCaption}
              />
              <TouchableOpacity
                style={[styles.allButton, { opacity: isSubmittingPhoto ? 0.6 : 1, alignItems: 'center' }]}
                onPress={handleAddPhoto}
                disabled={isSubmittingPhoto}
              >
                {isSubmittingPhoto ? <ActivityIndicator color="#fff" /> : <Text style={styles.allButtonText}>Paylaş</Text>}
              </TouchableOpacity>
            </View>
          )}

          {editingPhotoId && (
            <View style={{ backgroundColor: '#FFF5F7', borderRadius: 16, padding: 15, marginBottom: 15, borderWidth: 1, borderColor: '#F9A8D4' }}>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#DB7093', marginBottom: 10 }}>Fotoğrafı Düzenle</Text>
              <TextInput
                style={{ backgroundColor: '#fff', borderRadius: 8, padding: 8, marginBottom: 8, borderWidth: 1, borderColor: '#F9A8D4' }}
                placeholder="Fotoğraf linki (URL)"
                autoCapitalize="none"
                value={editPhotoUrl}
                onChangeText={setEditPhotoUrl}
              />
              <TextInput
                style={{ backgroundColor: '#fff', borderRadius: 8, padding: 8, marginBottom: 10, borderWidth: 1, borderColor: '#F9A8D4' }}
                placeholder="Açıklama"
                value={editPhotoCaption}
                onChangeText={setEditPhotoCaption}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={{ flex: 1, backgroundColor: palette.accent, borderRadius: 8, paddingVertical: 10, alignItems: 'center', opacity: isSavingPhotoEdit ? 0.6 : 1 }}
                  onPress={handleSaveEditPhoto}
                  disabled={isSavingPhotoEdit}
                >
                  {isSavingPhotoEdit ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontWeight: 'bold' }}>Kaydet</Text>}
                </TouchableOpacity>
                <TouchableOpacity
                  style={{ flex: 1, backgroundColor: '#E5E7EB', borderRadius: 8, paddingVertical: 10, alignItems: 'center' }}
                  onPress={cancelEditPhoto}
                >
                  <Text style={{ color: '#374151', fontWeight: 'bold' }}>İptal</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {loadingPhotos ? (
            <SectionStatus loading message="Fotoğraflar yükleniyor…" />
          ) : photosError ? (
            <SectionStatus message="Fotoğraflar yüklenemedi. Yeniden dene." onRetry={fetchVenuePhotos} />
          ) : taggedPhotos.length === 0 ? (
            <SectionStatus message="Henüz kimse etiketlememiş." />
          ) : (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                marginBottom: 20,
                marginHorizontal: -2,
              }}
            >
              {taggedPhotos.map((photo) => {
                const isMyPhoto = currentUser && currentUser.id === photo.user_id;

                return (
                  <View
                    key={photo.id}
                    style={{
                      width: '33.33%',
                      padding: 2,
                    }}
                  >
                    <TouchableOpacity
                      onPress={() => isMyPhoto && startEditPhoto(photo)}
                      activeOpacity={isMyPhoto ? 0.7 : 1}
                    >
                      <Image
                        source={{ uri: photo.image_url }}
                        style={{
                          width: '100%',
                          aspectRatio: 1,
                          borderRadius: 6,
                        }}
                      />

                      {isMyPhoto && (
                        <TouchableOpacity
                          style={{
                            position: 'absolute',
                            top: 4,
                            right: 4,
                            backgroundColor: 'rgba(0,0,0,0.6)',
                            width: 20,
                            height: 20,
                            borderRadius: 10,
                            justifyContent: 'center',
                            alignItems: 'center',
                          }}
                          onPress={() => handleDeletePhoto(photo.id)}
                        >
                          <Text
                            style={{
                              color: '#fff',
                              fontSize: 11,
                              fontWeight: 'bold',
                            }}
                          >
                            ✕
                          </Text>
                        </TouchableOpacity>
                      )}
                    </TouchableOpacity>
                    <ContentActions kind="venue_photo" contentId={photo.id} userId={photo.user_id} onBlocked={fetchVenuePhotos} />
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}
    </ScrollView>
    </SafeAreaView>
  );
}
