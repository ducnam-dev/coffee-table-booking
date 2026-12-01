import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  Image,
  BackHandler,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { useAppDispatch, useAppSelector } from '../../store';
import { setMenuItems, addToCart } from '../../store/slices/menuSlice';
import { addFavoriteItem, removeFavoriteItem, setFavorites } from '../../store/slices/trackingSlice';
import { MenuModel } from '../../models/MenuModel';
import { TrackingModel } from '../../models/TrackingModel';
import { MenuItem, MenuCategory } from '../../types';

interface MenuViewProps {
  route?: { params?: { fromBooking?: boolean } };
  navigation: any;
}

const CATEGORIES: { key: MenuCategory | 'ALL'; label: string; icon: any }[] = [
  { key: 'ALL', label: 'Tất cả', icon: 'apps-outline' },
  { key: 'COFFEE', label: 'Cà phê', icon: 'cafe-outline' },
  { key: 'TEA', label: 'Trà trái cây', icon: 'leaf-outline' },
  { key: 'FREEZE', label: 'Đá xay', icon: 'snow-outline' },
  { key: 'PASTRY', label: 'Bánh ngọt', icon: 'restaurant-outline' },
];

export const MenuView: React.FC<MenuViewProps> = ({ route, navigation }) => {
  const dispatch = useAppDispatch();
  const responsive = useResponsive();
  const user = useAppSelector((state) => state.auth.user);
  const menuItems = useAppSelector((state) => state.menu.items);
  const cart = useAppSelector((state) => state.menu.cart);
  const favorites = useAppSelector((state) => state.tracking.favorites);

  const [selectedCat, setSelectedCat] = useState<MenuCategory | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (menuItems.length === 0) {
      MenuModel.getAllMenuItems().then((data) => dispatch(setMenuItems(data)));
    }
    const userId = user?.id || 2;
    TrackingModel.getFavorites(userId).then((favs) => dispatch(setFavorites(favs)));
  }, [dispatch, menuItems.length, user]);

  const handleToggleFavorite = async (item: MenuItem) => {
    const userId = user?.id || 2;
    const isFav = favorites.includes(item.id);
    if (isFav) {
      dispatch(removeFavoriteItem(item.id));
      await TrackingModel.removeFavorite(userId, item.id);
      TrackingModel.trackEvent(userId, item.id, 'unfavorite');
    } else {
      dispatch(addFavoriteItem(item.id));
      await TrackingModel.addFavorite(userId, item.id);
      TrackingModel.trackEvent(userId, item.id, 'favorite');
    }
  };

  const filteredItems = menuItems.filter((item) => {
    const matchCat = selectedCat === 'ALL' || item.category === selectedCat;
    const matchSearch =
      !searchQuery ||
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  const insets = useSafeAreaInsets();
  const cartTotalItems = cart.reduce((sum, i) => sum + i.quantity, 0);

  const handleQuickAdd = (item: MenuItem) => {
    const userId = user?.id || 2;
    TrackingModel.trackEvent(userId, item.id, 'order');
    dispatch(
      addToCart({
        menuItemId: item.id,
        name: item.name,
        price: item.price,
        quantity: 1,
      })
    );
    Alert.alert(
      'Đã Thêm Món Vào Đặt Bàn',
      `Đã thêm "${item.name}" vào danh sách đặt trước!`,
      [
        {
          text: 'Chọn Thêm Món Khác',
          style: 'cancel',
        },
        {
          text: 'Quay Lại Đặt Bàn',
          style: 'default',
          onPress: () => navigation.navigate('CustomerTabs', { screen: 'Booking' }),
        },
      ]
    );
  };

  const handleBack = () => {
    // Luôn ưu tiên quay về màn hình Đặt Bàn nếu đang trong luồng đặt hoặc giỏ có món
    if (route?.params?.fromBooking || cart.length > 0) {
      navigation.navigate('CustomerTabs', { screen: 'Booking' });
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('CustomerTabs', { screen: 'Booking' });
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      if (route?.params?.fromBooking || cart.length > 0) {
        navigation.navigate('CustomerTabs', { screen: 'Booking' });
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [route?.params?.fromBooking, cart.length, navigation]);

  return (
    <View style={styles.container}>
      {/* Header with Search Input */}
      <View
        style={[
          styles.headerOuter,
          {
            paddingTop: Math.max(insets.top, 16) + spacing.xs,
          },
        ]}
      >
        <View style={[styles.header, { paddingHorizontal: responsive.horizontalPadding }, responsive.pageContainerStyle]}>
          <View style={styles.headerTopRow}>
            <View style={styles.headerLeftGroup}>
              <AnimatedScaleButton
                onPress={handleBack}
                style={styles.backBtn}
                accessibilityLabel="Quay lại"
              >
                <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
              </AnimatedScaleButton>
              <Text style={styles.headerTitle} accessibilityRole="header">Thực Đơn Quán</Text>
              {cartTotalItems > 0 && (
                <View style={styles.cartCountBadge}>
                  <Ionicons name="cart" size={13} color={colors.primaryDark} />
                  <Text style={styles.cartCountBadgeText}>{cartTotalItems} món</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.searchBar}>
            <Ionicons name="search-outline" size={20} color={colors.textMuted} style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Tìm cà phê, trà sen, bánh ngọt..."
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Tìm kiếm món trong thực đơn"
            />
            {searchQuery ? (
              <AnimatedScaleButton
                onPress={() => setSearchQuery('')}
                style={styles.clearBtn}
                accessibilityLabel="Xóa từ khóa tìm kiếm"
              >
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </AnimatedScaleButton>
            ) : null}
          </View>

          {/* Category Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryScroll}
          >
            {CATEGORIES.map((cat) => {
              const isSelected = selectedCat === cat.key;
              return (
                <AnimatedScaleButton
                  key={cat.key}
                  onPress={() => setSelectedCat(cat.key)}
                  style={[styles.categoryChip, isSelected && styles.categoryChipActive]}
                  accessibilityLabel={`Danh mục ${cat.label}`}
                  accessibilityState={{ selected: isSelected }}
                >
                  <Ionicons
                    name={cat.icon}
                    size={16}
                    color={isSelected ? colors.textInverse : colors.textSecondary}
                  />
                  <Text
                    style={[styles.categoryChipText, isSelected && styles.categoryChipTextActive]}
                  >
                    {cat.label}
                  </Text>
                </AnimatedScaleButton>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* Menu Item Grid */}
      <ScrollView
        contentContainerStyle={[
          styles.listContainer,
          { paddingHorizontal: responsive.horizontalPadding },
          responsive.pageContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.gridWrap,
            responsive.columns > 1 && { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
          ]}
        >
          {filteredItems.map((item) => {
            const availableWidth = responsive.contentWidth - responsive.horizontalPadding * 2;
            const itemWidth =
              responsive.columns > 1
                ? Math.floor((availableWidth - (responsive.columns - 1) * spacing.md) / responsive.columns)
                : '100%';
            const isFav = favorites.includes(item.id);

            return (
              <View
                key={item.id}
                style={[styles.itemCardWrap, { width: itemWidth as any }]}
              >
                <BentoCard variant="elevated" padding="md" style={styles.cardContent}>
                  <AnimatedScaleButton
                    onPress={() => navigation.navigate('DrinkDetail', { drink: item })}
                    accessibilityLabel={`Xem chi tiết ${item.name}`}
                  >
                    <Image
                      source={{ uri: item.image }}
                      style={styles.itemImage}
                      accessibilityLabel={`Hình ảnh ${item.name}`}
                    />
                  </AnimatedScaleButton>
                  <View style={styles.itemInfo}>
                    <AnimatedScaleButton
                      onPress={() => navigation.navigate('DrinkDetail', { drink: item })}
                      style={styles.itemMetaTap}
                      accessibilityLabel={`${item.name}, giá ${item.price.toLocaleString('vi-VN')} đồng`}
                    >
                      {item.isSignature && (
                        <Badge label="ĐẶC SẢN" variant="amber" style={styles.badge} />
                      )}
                      <Text style={styles.itemName} numberOfLines={2}>
                        {item.name}
                      </Text>
                      <Text style={styles.itemDesc} numberOfLines={2}>
                        {item.description}
                      </Text>
                    </AnimatedScaleButton>
                    <View style={styles.cardFooter}>
                      <Text style={styles.itemPrice}>
                        {item.price.toLocaleString('vi-VN')} đ
                      </Text>
                      <View style={styles.cardActionRow}>
                        <AnimatedScaleButton
                          onPress={() => handleToggleFavorite(item)}
                          accessibilityLabel={isFav ? `Bỏ yêu thích ${item.name}` : `Yêu thích ${item.name}`}
                          accessibilityState={{ selected: isFav }}
                          style={[
                            styles.favBtn,
                            { backgroundColor: isFav ? colors.dangerSubtle : colors.surfaceSubtle },
                          ]}
                        >
                          <Ionicons
                            name={isFav ? 'heart' : 'heart-outline'}
                            size={18}
                            color={isFav ? colors.danger : colors.textMuted}
                          />
                        </AnimatedScaleButton>
                        <AnimatedScaleButton
                          onPress={() => handleQuickAdd(item)}
                          style={styles.addBtn}
                          accessibilityLabel={`Thêm ${item.name} vào đặt bàn`}
                        >
                          <Ionicons name="add" size={20} color={colors.textInverse} />
                        </AnimatedScaleButton>
                      </View>
                    </View>
                  </View>
                </BentoCard>
              </View>
            );
          })}
        </View>

        {filteredItems.length === 0 && (
          <View style={styles.emptyWrap}>
            <Ionicons name="cafe-outline" size={48} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Không tìm thấy món phù hợp</Text>
            <Text style={styles.emptyDesc}>Vui lòng thử tìm từ khóa khác hoặc đổi danh mục</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerOuter: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  header: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...typography.h1,
    fontSize: 22,
  },
  cartCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  cartCountBadgeText: {
    ...typography.caption,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  searchIcon: {
    marginRight: spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
    minHeight: 44,
  },
  clearBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryScroll: {
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  categoryChipActive: {
    backgroundColor: colors.espresso,
    borderColor: colors.espresso,
  },
  categoryChipText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  categoryChipTextActive: {
    color: colors.textInverse,
    fontWeight: '700',
  },
  listContainer: {
    paddingVertical: spacing.lg,
    paddingBottom: 90,
  },
  gridWrap: {
    gap: spacing.md,
  },
  itemCardWrap: {
    marginBottom: spacing.xs,
  },
  cardContent: {
    flexDirection: 'row',
    padding: spacing.md,
  },
  itemImage: {
    width: 90,
    height: 90,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  itemInfo: {
    flex: 1,
    marginLeft: spacing.md,
    justifyContent: 'space-between',
  },
  itemMetaTap: {
    alignItems: 'flex-start',
    minHeight: 44,
  },
  badge: {
    marginBottom: 4,
  },
  itemName: {
    ...typography.bodyLarge,
    fontWeight: '700',
  },
  itemDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  itemPrice: {
    ...typography.bodyLarge,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  favBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.huge,
  },
  emptyTitle: {
    ...typography.h3,
    marginTop: spacing.md,
  },
  emptyDesc: {
    ...typography.bodySmall,
    color: colors.textMuted,
    marginTop: 4,
  },
});

export default MenuView;

