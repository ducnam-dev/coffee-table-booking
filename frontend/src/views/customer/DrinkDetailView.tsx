import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Image, StyleSheet, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { Badge } from '../../components/Badge';
import { useAppDispatch, useAppSelector } from '../../store';
import { addToCart } from '../../store/slices/menuSlice';
import { addFavoriteItem, removeFavoriteItem } from '../../store/slices/trackingSlice';
import { TrackingModel } from '../../models/TrackingModel';
import { MenuItem } from '../../types';

interface DrinkDetailViewProps {
  route: { params: { drink: MenuItem } };
  navigation: any;
}

export const DrinkDetailView: React.FC<DrinkDetailViewProps> = ({ route, navigation }) => {
  const { drink } = route.params;
  const dispatch = useAppDispatch();
  const insets = useSafeAreaInsets();
  const responsive = useResponsive();
  const user = useAppSelector((state) => state.auth.user);
  const favorites = useAppSelector((state) => state.tracking.favorites);

  useEffect(() => {
    const userId = user?.id || 2;
    TrackingModel.trackEvent(userId, drink.id, 'view');
  }, [user, drink.id]);

  const isFavorite = favorites.includes(drink.id);

  const handleToggleFavorite = async () => {
    const userId = user?.id || 2;
    if (isFavorite) {
      dispatch(removeFavoriteItem(drink.id));
      await TrackingModel.removeFavorite(userId, drink.id);
      TrackingModel.trackEvent(userId, drink.id, 'unfavorite');
    } else {
      dispatch(addFavoriteItem(drink.id));
      await TrackingModel.addFavorite(userId, drink.id);
      TrackingModel.trackEvent(userId, drink.id, 'favorite');
    }
  };

  const [quantity, setQuantity] = useState(1);
  const [size, setSize] = useState<'M' | 'L'>('M');
  const [sugar, setSugar] = useState('50%');
  const [ice, setIce] = useState('Bình thường');
  const [selectedToppings, setSelectedToppings] = useState<string[]>([]);

  const sugarOptions = drink.sweetnessOptions || ['0%', '30%', '50%', '100%'];
  const iceOptions = drink.iceOptions || ['Không đá', 'Ít đá', 'Bình thường'];
  const toppingList = drink.toppings || [
    { name: 'Kem muối thêm', price: 10000 },
    { name: 'Thạch cà phê', price: 8000 },
    { name: 'Trân châu trắng', price: 10000 },
  ];

  const sizeUpPrice = size === 'L' ? 8000 : 0;
  const toppingTotal = selectedToppings.reduce((sum, name) => {
    const t = toppingList.find((item) => item.name === name);
    return sum + (t ? t.price : 0);
  }, 0);
  const unitPrice = drink.price + sizeUpPrice + toppingTotal;
  const finalPrice = unitPrice * quantity;

  const toggleTopping = (name: string) => {
    if (selectedToppings.includes(name)) {
      setSelectedToppings(selectedToppings.filter((t) => t !== name));
    } else {
      setSelectedToppings([...selectedToppings, name]);
    }
  };

  const handleAddToCart = () => {
    const userId = user?.id || 2;
    TrackingModel.trackEvent(userId, drink.id, 'order');
    dispatch(
      addToCart({
        menuItemId: drink.id,
        name: `${drink.name} (Size ${size})`,
        price: unitPrice,
        quantity,
        size,
        sugar,
        ice,
        toppings: selectedToppings,
      })
    );
    Alert.alert('Đã Thêm Món Vào Đặt Bàn', `Đã thêm "${drink.name}" vào danh sách đặt trước!`, [
      {
        text: 'Quay Lại Đặt Bàn',
        style: 'default',
        onPress: () => navigation.navigate('CustomerTabs', { screen: 'Booking' }),
      },
      {
        text: 'Chọn Thêm Món Khác',
        style: 'cancel',
        onPress: () => navigation.goBack(),
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: 100 + Math.max(insets.bottom, 12) },
          responsive.pageContainerStyle,
        ]}
      >
        {/* Cover Image & Header Controls */}
        <View style={styles.imageContainer}>
          <Image
            source={{ uri: drink.image }}
            style={styles.heroImage}
            accessibilityLabel={`Hình ảnh ${drink.name}`}
          />
          <AnimatedScaleButton
            onPress={() => navigation.goBack()}
            style={[styles.backBtn, { top: Math.max(insets.top + 8, 24) }]}
            accessibilityLabel="Quay lại"
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </AnimatedScaleButton>
          <AnimatedScaleButton
            onPress={handleToggleFavorite}
            style={[styles.favTopBtn, { top: Math.max(insets.top + 8, 24) }]}
            accessibilityLabel={isFavorite ? `Bỏ yêu thích ${drink.name}` : `Yêu thích ${drink.name}`}
            accessibilityState={{ selected: isFavorite }}
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={22}
              color={isFavorite ? colors.danger : colors.textPrimary}
            />
          </AnimatedScaleButton>
        </View>

        <View style={[styles.contentWrap, { paddingHorizontal: responsive.horizontalPadding }]}>
          <View>
            <View style={styles.titleRow}>
              <View style={styles.titleCol}>
                {drink.isSignature && <Badge label="ĐẶC SẢN NỔI BẬT" variant="amber" style={styles.badge} />}
                <Text style={styles.drinkName} accessibilityRole="header">{drink.name}</Text>
              </View>
              <Text style={styles.price}>{drink.price.toLocaleString('vi-VN')} đ</Text>
            </View>

            <Text style={styles.description}>{drink.description}</Text>
          </View>

          {/* Size Selection */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Chọn Kích Thước (Size)</Text>
            <View style={styles.optionsRow}>
              {(['M', 'L'] as const).map((s) => (
                <AnimatedScaleButton
                  key={s}
                  onPress={() => setSize(s)}
                  style={[styles.optionBtn, size === s && styles.optionBtnActive]}
                  accessibilityLabel={`Size ${s}${s === 'L' ? ', thêm 8.000 đồng' : ''}`}
                  accessibilityState={{ selected: size === s }}
                >
                  <Text style={[styles.optionBtnText, size === s && styles.optionBtnTextActive]}>
                    Size {s} {s === 'L' ? '(+8.000 đ)' : ''}
                  </Text>
                </AnimatedScaleButton>
              ))}
            </View>
          </View>

          {/* Sugar Selection */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Độ Ngọt (Lượng Đường)</Text>
            <View style={styles.optionsRow}>
              {sugarOptions.map((s) => (
                <AnimatedScaleButton
                  key={s}
                  onPress={() => setSugar(s)}
                  style={[styles.optionBtnSmall, sugar === s && styles.optionBtnActive]}
                  accessibilityLabel={`Lượng đường ${s}`}
                  accessibilityState={{ selected: sugar === s }}
                >
                  <Text style={[styles.optionBtnText, sugar === s && styles.optionBtnTextActive]}>
                    {s}
                  </Text>
                </AnimatedScaleButton>
              ))}
            </View>
          </View>

          {/* Ice Selection */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Lượng Đá</Text>
            <View style={styles.optionsRow}>
              {iceOptions.map((i) => (
                <AnimatedScaleButton
                  key={i}
                  onPress={() => setIce(i)}
                  style={[styles.optionBtnSmall, ice === i && styles.optionBtnActive]}
                  accessibilityLabel={`Lượng đá ${i}`}
                  accessibilityState={{ selected: ice === i }}
                >
                  <Text style={[styles.optionBtnText, ice === i && styles.optionBtnTextActive]}>
                    {i}
                  </Text>
                </AnimatedScaleButton>
              ))}
            </View>
          </View>

          {/* Toppings Selection */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Topping Thêm</Text>
            <View style={styles.toppingsList}>
              {toppingList.map((top) => {
                const isChecked = selectedToppings.includes(top.name);
                return (
                  <AnimatedScaleButton
                    key={top.name}
                    onPress={() => toggleTopping(top.name)}
                    style={[styles.toppingItem, isChecked && styles.toppingItemActive]}
                    accessibilityLabel={`Topping ${top.name}, thêm ${top.price.toLocaleString('vi-VN')} đồng`}
                    accessibilityState={{ checked: isChecked }}
                  >
                    <View style={styles.toppingLeft}>
                      <Ionicons
                        name={isChecked ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={isChecked ? colors.primaryDark : colors.textMuted}
                      />
                      <Text style={styles.toppingName}>{top.name}</Text>
                    </View>
                    <Text style={styles.toppingPrice}>+{top.price.toLocaleString('vi-VN')} đ</Text>
                  </AnimatedScaleButton>
                );
              })}
            </View>
          </View>

          {/* Quantity Selector */}
          <View style={styles.qtyRow}>
            <Text style={styles.qtyLabel}>Số lượng</Text>
            <View style={styles.qtyControls}>
              <AnimatedScaleButton
                onPress={() => setQuantity(Math.max(1, quantity - 1))}
                style={styles.qtyBtn}
                accessibilityLabel="Giảm số lượng"
              >
                <Ionicons name="remove" size={18} color={colors.textPrimary} />
              </AnimatedScaleButton>
              <Text style={styles.qtyValue}>{quantity}</Text>
              <AnimatedScaleButton
                onPress={() => setQuantity(quantity + 1)}
                style={styles.qtyBtn}
                accessibilityLabel="Tăng số lượng"
              >
                <Ionicons name="add" size={18} color={colors.textPrimary} />
              </AnimatedScaleButton>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      <View style={styles.bottomBarOuter}>
        <View
          style={[
            styles.bottomBar,
            {
              minHeight: 68 + Math.max(insets.bottom, 12),
              paddingBottom: Math.max(insets.bottom, 12),
              paddingHorizontal: responsive.horizontalPadding,
            },
            responsive.pageContainerStyle,
          ]}
        >
          <View style={styles.bottomBarLeft}>
            <Text style={styles.bottomBarTotalLabel}>Tổng số tiền</Text>
            <Text style={styles.bottomBarTotalPrice}>{finalPrice.toLocaleString('vi-VN')} đ</Text>
          </View>
          <AnimatedScaleButton
            onPress={handleAddToCart}
            style={styles.orderBtn}
            accessibilityLabel={`Thêm ${quantity} ${drink.name} vào giỏ với giá ${finalPrice.toLocaleString('vi-VN')} đồng`}
          >
            <Ionicons name="cart-outline" size={20} color={colors.textInverse} />
            <Text style={styles.orderBtnText}>Thêm Vào Giỏ</Text>
          </AnimatedScaleButton>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    paddingBottom: 110,
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    height: 280,
  },
  heroImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceSubtle,
  },
  backBtn: {
    position: 'absolute',
    top: 24,
    left: spacing.lg,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.medium,
  },
  favTopBtn: {
    position: 'absolute',
    top: 24,
    right: spacing.lg,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.medium,
  },
  contentWrap: {
    paddingVertical: spacing.xl,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    marginTop: -20,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  titleCol: {
    flex: 1,
    marginRight: spacing.md,
  },
  badge: {
    marginBottom: spacing.xs,
  },
  drinkName: {
    ...typography.h1,
  },
  price: {
    ...typography.h2,
    color: colors.primaryDark,
  },
  description: {
    ...typography.body,
    marginTop: spacing.sm,
    color: colors.textSecondary,
    lineHeight: 24,
  },
  sectionCard: {
    marginTop: spacing.xl,
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionTitle: {
    ...typography.bodyLarge,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  optionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  optionBtn: {
    flex: 1,
    minWidth: 120,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  optionBtnSmall: {
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionBtnActive: {
    backgroundColor: colors.espresso,
    borderColor: colors.espresso,
  },
  optionBtnText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  optionBtnTextActive: {
    color: colors.textInverse,
    fontWeight: '700',
  },
  toppingsList: {
    gap: spacing.sm,
  },
  toppingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  toppingItemActive: {
    backgroundColor: colors.primarySubtle,
  },
  toppingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  toppingName: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  toppingPrice: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  qtyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xl,
    paddingVertical: spacing.sm,
  },
  qtyLabel: {
    ...typography.h3,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  qtyBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyValue: {
    ...typography.bodyLarge,
    fontWeight: '700',
    paddingHorizontal: spacing.md,
  },
  bottomBarOuter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    ...shadows.medium,
  },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  bottomBarLeft: {
    flex: 1,
  },
  bottomBarTotalLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  bottomBarTotalPrice: {
    ...typography.h2,
    color: colors.primaryDark,
  },
  orderBtn: {
    backgroundColor: colors.primary,
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...shadows.soft,
  },
  orderBtnText: {
    ...typography.bodyLarge,
    color: colors.textInverse,
    fontWeight: '700',
  },
});

export default DrinkDetailView;

