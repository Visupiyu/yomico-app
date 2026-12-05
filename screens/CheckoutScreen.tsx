import React, {
  useEffect,
  useState,
} from "react";

import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from "react-native";

import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { auth, db } from "../firebase/firebase";
import { payableTotal } from "../utils/priceRules";

import {
  getCartItems,
} from "../services/cartService";

import {
  createNotification,
} from "../services/notificationService";

import {
  validateCoupon,
} from "../services/couponService";

import {
  API_BASE_URL,
  appVersionHeaders,
  generateIdempotencyKey,
  handleAppUpdateRequired,
} from "../services/apiConfig";

import {
  PAY_ON_DELIVERY_METHOD,
  ONLINE_METHOD,
  formatPaymentMethod,
} from "../utils/paymentMethod";

import RazorpayCheckout from "react-native-razorpay";

import {
  getShippingSettings,
  calculateShipping,
  FREE_SHIPPING_THRESHOLD,
  STANDARD_SHIPPING_CHARGE,
  ShippingSettings,
} from "../services/shippingService";

import { useNavigation } from "@react-navigation/native";

import {
  NativeStackNavigationProp,
} from "@react-navigation/native-stack";

import {
  RootStackParamList,
} from "../navigation/AppNavigator";


type NavigationProp =
  NativeStackNavigationProp<
    RootStackParamList,
    "Checkout"
  >;


export default function CheckoutScreen() {

  const navigation =
    useNavigation<NavigationProp>();


  const [name, setName] =
    useState("");

  const [mobile, setMobile] =
    useState("");

  const [address, setAddress] =
    useState("");

  const [city, setCity] =
    useState("");

  const [pincode, setPincode] =
    useState("");


  const [loading, setLoading] =
    useState(false);

  // One key per Checkout visit — a retry within this same visit (including
  // a fast double-tap that slips past the `loading` guard below) reuses it,
  // so the server-side endpoint can recognize a retry instead of creating a
  // second order. A fresh visit to Checkout gets a fresh key.
  const [idempotencyKey] =
    useState(() => generateIdempotencyKey());

  // Customer-selectable: Pay on Delivery (UPI Only) or Pay Online (Razorpay).
  // Defaults to Pay on Delivery, preserving the previous only-option behavior
  // for anyone who never touches the Payment Method section.
  const [paymentMethod, setPaymentMethod] =
    useState(PAY_ON_DELIVERY_METHOD);

const [gstAmount, setGstAmount] =
  useState(0);

const [cartItemsTotalMRP, setCartItemsTotalMRP] =
  useState(0);

  const [addressLoading, setAddressLoading] =
    useState(true);

  const [savedAddresses, setSavedAddresses] =
    useState<any[]>([]);

  const [selectedAddressId, setSelectedAddressId] =
    useState<string | null>(null);

  const [showAddressPicker, setShowAddressPicker] =
    useState(false);

  const [couponCode, setCouponCode] =
    useState("");

  const [appliedCoupon, setAppliedCoupon] =
    useState<{ code: string; discountAmount: number } | null>(null);

  const [couponError, setCouponError] =
    useState("");

  const [applyingCoupon, setApplyingCoupon] =
    useState(false);


    const [subtotal, setSubtotal] =
    useState(0);


  const [shippingAmount, setShippingAmount] =
    useState(0);

  const [shippingSettings, setShippingSettings] =
    useState<ShippingSettings>({
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      standardShippingCharge: STANDARD_SHIPPING_CHARGE,
    });



  useEffect(() => {

    loadSavedAddress();
     loadCartSummary();
    getShippingSettings().then(setShippingSettings);

  }, []);

  // Shipping recomputes whenever the subtotal changes, or once the live
  // settings values load in behind the defaults — mirrors yogi-mart-next's
  // checkout page so both apps land on the same shipping figure.
  useEffect(() => {

    setShippingAmount(
      calculateShipping(subtotal, shippingSettings)
    );

  }, [subtotal, shippingSettings]);
async function loadCartSummary() {

  try {

    const items =
      (await getCartItems()).filter(
        (item: any) => !item.savedForLater
      );
      const calculatedMRP =
  items.reduce(
    (
      sum: number,
      item: any
    ) =>
      sum +
      Number(
        item.mrp || item.price
      ) *
        Number(item.quantity),
    0
  );

setCartItemsTotalMRP(
  calculatedMRP
);

    const calculatedSubtotal =
      items.reduce(
        (
          sum: number,
          item: any
        ) =>
          sum +
          Number(item.price) *
            Number(item.quantity),
        0
      );

    // Prices are GST-inclusive (utils/priceRules.ts), exactly as the server
    // charges: GST is never added on top of the item prices, and the server
    // stores the mobile order's gstAmount as 0.
    const calculatedGst = 0;

    setSubtotal(
      calculatedSubtotal
    );

    setGstAmount(
      calculatedGst
    );

  } catch (error) {

    console.log(
      "Cart summary error:",
      error
    );

  }

}

  function selectAddress(savedAddress: any) {

    setSelectedAddressId(savedAddress.id);

    setName(
      savedAddress.name || ""
    );

    setMobile(
      savedAddress.mobile || ""
    );

    setAddress(
      savedAddress.address || ""
    );

    setCity(
      savedAddress.city || ""
    );

    setPincode(
      savedAddress.pincode || ""
    );

    setShowAddressPicker(false);

  }


  async function loadSavedAddress() {

    const user =
      auth.currentUser;


    if (!user) {

      setAddressLoading(false);

      return;

    }


    try {

      const addressQuery =
        query(
          collection(
            db,
            "addresses"
          ),
          where(
            "userId",
            "==",
            user.uid
          )
        );


      const snapshot =
        await getDocs(
          addressQuery
        );


      if (
        !snapshot.empty
      ) {

        const allAddresses =
          snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }));

        allAddresses.sort(
          (a: any, b: any) =>
            (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0)
        );

        setSavedAddresses(allAddresses);

        selectAddress(allAddresses[0]);

      }

    } catch (error) {

      console.log(
        "Saved address loading error:",
        error
      );

    } finally {

      setAddressLoading(false);

    }

  }


  async function applyCoupon() {

    setCouponError("");

    try {

      setApplyingCoupon(true);

      const result = await validateCoupon(
        couponCode,
        subtotal
      );

      setAppliedCoupon(result);

    } catch (error: any) {

      setAppliedCoupon(null);

      setCouponError(
        error.message || "Unable to apply coupon."
      );

    } finally {

      setApplyingCoupon(false);

    }

  }


  function removeCoupon() {

    setAppliedCoupon(null);

    setCouponCode("");

    setCouponError("");

  }


  async function placeOrder() {

    // The Place Order button disables on `loading`, but that's a
    // state update — two taps close enough together (a double-tap)
    // can both fire onPress before the re-render commits, each
    // reading `loading` as still false and creating its own order.
    // This synchronous check inside the handler closes that window;
    // the disabled/opacity UI is just the visual reflection of it.
    if (loading) {
      return;
    }

    if (
      !name.trim() ||
      !mobile.trim() ||
      !address.trim() ||
      !city.trim() ||
      !pincode.trim()
    ) {

      Alert.alert(
        "Missing Information",
        "Please fill all delivery details."
      );

      return;

    }


    if (
      mobile.trim().length < 10
    ) {

      Alert.alert(
        "Invalid Mobile",
        "Please enter a valid mobile number."
      );

      return;

    }


    if (
      pincode.trim().length !== 6
    ) {

      Alert.alert(
        "Invalid PIN Code",
        "Please enter a valid 6-digit PIN code."
      );

      return;

    }


    const user =
      auth.currentUser;


    if (!user) {

      Alert.alert(
        "Login Required",
        "Please login before placing an order."
      );

     navigation.navigate("MainTabs", {
  screen: "LoginTab",
});

      return;

    }


    try {

      setLoading(true);


      const flattenedAddress = [
        address.trim(),
        city.trim(),
        pincode.trim(),
      ]
        .filter(Boolean)
        .join(", ");


      /*
       * Order creation is server-authoritative — firestore.rules deny
       * client-side `orders` create entirely (the same protection the
       * web checkout has), so this calls app/api/mobile/place-order
       * (Visupiyu/yogi) instead of writing the order/stock changes
       * directly. The server re-derives every price from the live
       * product data and re-reads the caller's own current cart; it
       * never trusts a client-supplied total, item list or coupon
       * discount. idempotencyKey lets a retry (including a fast
       * double-tap) return the same order instead of creating a
       * second one.
       */

      // DIAGNOSTIC (temporary): a live COD test failed with the generic
      // "Unable to place your order" message, and Vercel's Function Logs
      // showed no matching /api/mobile/place-order request at all — so
      // whatever failed happened client-side, before fetch() ever ran.
      // getIdToken() was the prime suspect: it previously had no try/catch
      // of its own, so a throw here fell straight through to the outer
      // catch below and produced that exact generic message with nothing
      // useful logged anywhere. Wrapping it separately, with its own
      // logging and a distinct alert, is what will actually tell us
      // whether this is the failure point on the next attempt.
      console.log(
        "[Checkout] placeOrder: fetching ID token..."
      );

      let idToken: string;

      try {

        idToken =
          await user.getIdToken();

        console.log(
          "[Checkout] placeOrder: ID token acquired, length =",
          idToken?.length
        );

      } catch (tokenError: any) {

        console.log(
          "[Checkout] placeOrder: getIdToken() FAILED:",
          "name=", tokenError?.name,
          "code=", tokenError?.code,
          "message=", tokenError?.message,
          tokenError
        );

        Alert.alert(
          "Session Error",
          "Couldn't verify your login session. Please log out and log back in, then try again."
        );

        return;

      }

      if (paymentMethod === ONLINE_METHOD) {
        await payOnline(idToken, flattenedAddress);
        return;
      }

      let response: Response;

      try {

        console.log(
          "[Checkout] placeOrder: sending request to",
          `${API_BASE_URL}/api/mobile/place-order`
        );

        response = await fetch(
          `${API_BASE_URL}/api/mobile/place-order`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
              ...appVersionHeaders(),
            },
            body: JSON.stringify({
              idempotencyKey,
              customerName: name.trim(),
              phone: mobile.trim(),
              address: flattenedAddress,
              couponCode: appliedCoupon?.code || null,
            }),
          }
        );

        console.log(
          "[Checkout] placeOrder: response received, status =",
          response.status
        );

      } catch (networkError: any) {

        console.log(
          "[Checkout] placeOrder: fetch() FAILED:",
          "name=", networkError?.name,
          "message=", networkError?.message,
          networkError
        );

        Alert.alert(
          "Connection Error",
          "Couldn't reach YOMICO. Please check your internet connection and try again."
        );

        return;

      }

      const data =
        await response.json().catch((parseError) => {

          console.log(
            "[Checkout] placeOrder: response.json() FAILED:",
            parseError
          );

          return {};

        });

      if (!response.ok) {

        // This build is no longer supported: show the update prompt.
        if (handleAppUpdateRequired(data)) {
          return;
        }

        if (
          data.error === "Your cart is empty."
        ) {

          Alert.alert(
            "Cart Empty",
            "Your cart is empty."
          );

          navigation.navigate("MainTabs", {
  screen: "CartTab",
});

          return;

        }

        // The endpoint returns 409 for stock/product-availability
        // failures — the only error messages safe to show the
        // customer directly (mirrors the previous client-side
        // transaction's plain-Error-vs-FirebaseError distinction).
        if (response.status === 409) {

          Alert.alert(
            "Stock Unavailable",
            data.error ||
              "One or more items in your cart are no longer available in the requested quantity."
          );

          return;

        }

        // Any other 400 (an invalid/expired/re-checked coupon being
        // the realistic case, since delivery details are already
        // validated above before this request is ever sent) — the
        // server's message is customer-safe and specific either way.
        if (
          response.status === 400 &&
          data.error
        ) {

          Alert.alert(
            "Order Failed",
            data.error
          );

          return;

        }

        throw new Error(
          data.error || "Order request failed"
        );

      }

      const total = Number(data.total || 0);

      try {

        await createNotification({
          userId: user.uid,
          title: "Order Placed",
          message: `Your order for ₹${total.toFixed(0)} has been placed successfully.`,
        });

      } catch (notificationError) {

        console.log(
          "Order notification error:",
          notificationError
        );

      }


      Alert.alert(
        "🎉 Your Order is Confirmed!",
        `Payment: Pay on Delivery (UPI Only)\nAmount to Pay: ₹${total.toFixed(0)}\n\nPlease pay the exact amount by UPI when your order arrives.`,
        [
          {
            text: "OK",
            onPress: () =>
              navigation.replace("MainTabs", {
  screen: "HomeTab",
}
              ),
          },
        ]
      );


    } catch (error: any) {

      // DIAGNOSTIC (temporary): getIdToken() and fetch() now have their
      // own specific catch blocks above, each with their own alert and
      // logging — reaching this one means the failure is neither of
      // those. Logging name/code/message/stack explicitly here so a
      // failure that reaches this branch is actually diagnosable, unlike
      // before.
      console.log(
        "[Checkout] placeOrder: reached OUTER catch (not getIdToken/fetch):",
        "name=", error?.name,
        "code=", error?.code,
        "message=", error?.message,
        "stack=", error?.stack,
        error
      );

      Alert.alert(
        "Order Failed",
        "Unable to place your order. Please try again."
      );

    } finally {

      setLoading(false);

    }

  }


  // Pay Online (Razorpay): UPI, Cards & Netbanking. Called from placeOrder()
  // after delivery-detail validation and login already passed and the ID
  // token has already been fetched — this only handles the payment itself.
  //
  // On a successful Razorpay result this does NOT treat the order as placed:
  // the three identifiers Razorpay returns go to
  // app/api/mobile/finalize-payment, which independently re-verifies the
  // signature and the payment with Razorpay itself (via
  // lib/razorpayVerify.ts, shared with the web checkout and the webhook)
  // before any YOMICO order is written. A failed or cancelled Razorpay sheet
  // (the .catch below) creates nothing and leaves the cart untouched, so the
  // customer can simply try again.
  //
  // RazorpayCheckout.open() itself is Promise-based (react-native-razorpay
  // v3) and removes its own internal event listeners on both the success and
  // the failure path — see node_modules/react-native-razorpay/
  // RazorpayCheckout.js's removeSubscriptions() — so there is nothing further
  // to clean up here.
  async function payOnline(
    idToken: string,
    flattenedAddress: string
  ) {

    let createResponse: Response;

    try {

      console.log(
        "[Checkout] payOnline: creating Razorpay order..."
      );

      createResponse = await fetch(
        `${API_BASE_URL}/api/mobile/create-payment-order`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
            ...appVersionHeaders(),
          },
          body: JSON.stringify({
            customerName: name.trim(),
            phone: mobile.trim(),
            address: flattenedAddress,
            couponCode: appliedCoupon?.code || null,
          }),
        }
      );

    } catch (networkError: any) {

      console.log(
        "[Checkout] payOnline: create-payment-order fetch FAILED:",
        networkError?.message,
        networkError
      );

      Alert.alert(
        "Connection Error",
        "Couldn't reach YOMICO. Please check your internet connection and try again."
      );

      return;

    }

    const createData =
      await createResponse.json().catch(() => ({}));

    if (!createResponse.ok) {

      // This build is no longer supported: show the update prompt.
      if (handleAppUpdateRequired(createData)) {
        return;
      }

      if (createData.error === "Your cart is empty.") {

        Alert.alert(
          "Cart Empty",
          "Your cart is empty."
        );

        navigation.navigate("MainTabs", {
          screen: "CartTab",
        });

        return;

      }

      if (createResponse.status === 409) {

        Alert.alert(
          "Stock Unavailable",
          createData.error ||
            "One or more items in your cart are no longer available in the requested quantity."
        );

        return;

      }

      if (
        createResponse.status === 400 &&
        createData.error
      ) {

        Alert.alert(
          "Order Failed",
          createData.error
        );

        return;

      }

      Alert.alert(
        "Payment Failed",
        createData.error || "Couldn't start payment. Please try again."
      );

      return;

    }

    const { razorpayOrderId, amount, currency, keyId } = createData;

    let paymentResult: {
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    };

    try {

      paymentResult = await RazorpayCheckout.open({
        key: keyId,
        amount,
        currency,
        order_id: razorpayOrderId,
        name: "YOMICO",
        description: "Order payment",
        prefill: {
          name: name.trim(),
          contact: mobile.trim(),
          email: auth.currentUser?.email || undefined,
        },
        theme: {
          color: "#16A34A",
        },
      });

    } catch (paymentError: any) {

      // Razorpay rejects this promise on both a genuine failure AND a plain
      // customer cancellation — nothing has been charged either way, and no
      // YOMICO order exists, so this is always safe to just let them retry.
      console.log(
        "[Checkout] payOnline: Razorpay checkout did not complete:",
        paymentError?.description ||
          paymentError?.error?.description,
        paymentError
      );

      Alert.alert(
        "Payment Not Completed",
        "Your payment was not completed and nothing has been charged. You can try again."
      );

      return;

    }

    let finalizeResponse: Response;

    try {

      finalizeResponse = await fetch(
        `${API_BASE_URL}/api/mobile/finalize-payment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
            // Sent for visibility only: finalize-payment is never version-
            // gated, because the customer has already paid at this point.
            ...appVersionHeaders(),
          },
          body: JSON.stringify({
            razorpay_order_id: paymentResult.razorpay_order_id,
            razorpay_payment_id: paymentResult.razorpay_payment_id,
            razorpay_signature: paymentResult.razorpay_signature,
          }),
        }
      );

    } catch (networkError: any) {

      console.log(
        "[Checkout] payOnline: finalize-payment fetch FAILED:",
        networkError?.message,
        networkError
      );

      Alert.alert(
        "Confirming Your Payment",
        "Your payment was received but we couldn't reach YOMICO to confirm it. Please check My Orders in a moment — do not pay again."
      );

      return;

    }

    const finalizeData =
      await finalizeResponse.json().catch(() => ({}));

    if (!finalizeResponse.ok || finalizeData.error) {

      Alert.alert(
        "Confirming Your Payment",
        finalizeData.error ||
          "Your payment was received. Please check My Orders in a moment — do not pay again."
      );

      return;

    }

    const total = Number(finalizeData.total || 0);

    try {

      await createNotification({
        userId: auth.currentUser!.uid,
        title: "Order Placed",
        message: `Your order for ₹${total.toFixed(0)} has been placed successfully.`,
      });

    } catch (notificationError) {

      console.log(
        "Order notification error:",
        notificationError
      );

    }

    Alert.alert(
      "🎉 Your Order is Confirmed!",
      `Payment: Pay Online (Razorpay)\nAmount Paid: ₹${total.toFixed(0)}`,
      [
        {
          text: "OK",
          onPress: () =>
            navigation.replace("MainTabs", {
              screen: "HomeTab",
            }),
        },
      ]
    );

  }


  // Same formula and en-IN formatting the website's checkout/order-creation
  // routes already use (today + 5 calendar days) — see yogi/app/checkout
  // /page.tsx and yogi/app/api/place-order/route.ts's deliveryDateString().
  // Computed from "now" since no order exists yet at checkout time; this
  // replaces the old customer-selectable Today/Tomorrow time-window picker,
  // which promised delivery windows the confirm-then-fulfil workflow
  // couldn't actually guarantee.
  function getEstimatedDeliveryDate() {

    const date = new Date();

    date.setDate(date.getDate() + 5);

    return date.toLocaleDateString(
      "en-IN",
      {
        day: "numeric",
        month: "short",
        year: "numeric",
      }
    );

  }


  return (

    <SafeAreaView
      style={styles.container}
    >

      <ScrollView
        showsVerticalScrollIndicator={
          false
        }
      >

        {/* HEADER */}

        <View
          style={styles.header}
        >

          <Text
            allowFontScaling={false}
            style={styles.title}
          >
            Checkout
          </Text>


          <Text
            allowFontScaling={false}
            style={styles.subtitle}
          >
            Delivery Details
          </Text>

        </View>


        {/* SAVED ADDRESS MESSAGE */}

        {!addressLoading &&
          name &&
          address && (

          <View
            style={styles.savedAddressBanner}
          >

            <View style={styles.savedAddressRow}>

              <View style={{ flex: 1 }}>

                <Text
                  style={
                    styles.savedAddressTitle
                  }
                >
                  ✓ Saved address loaded
                </Text>

                <Text
                  style={
                    styles.savedAddressText
                  }
                >
                  Your saved delivery address
                  has been filled automatically.
                </Text>

              </View>

              {savedAddresses.length > 1 && (

                <TouchableOpacity
                  onPress={() =>
                    setShowAddressPicker(!showAddressPicker)
                  }
                >

                  <Text style={styles.changeAddressText}>
                    {showAddressPicker ? "Hide" : "Change"}
                  </Text>

                </TouchableOpacity>

              )}

            </View>

            {showAddressPicker && (

              <View style={styles.addressPickerList}>

                {savedAddresses.map((item) => (

                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.addressPickerCard,
                      selectedAddressId === item.id &&
                        styles.addressPickerCardActive,
                    ]}
                    activeOpacity={0.8}
                    onPress={() => selectAddress(item)}
                  >

                    <View style={styles.addressPickerRow}>

                      <Text style={styles.addressPickerName}>
                        {item.name}
                      </Text>

                      {item.isDefault && (

                        <Text style={styles.addressPickerDefault}>
                          Default
                        </Text>

                      )}

                    </View>

                    <Text
                      style={styles.addressPickerText}
                      numberOfLines={1}
                    >
                      {item.address}, {item.city} {item.pincode}
                    </Text>

                  </TouchableOpacity>

                ))}

              </View>

            )}

          </View>

        )}


        {/* DELIVERY FORM */}

        <View
          style={styles.form}
        >

          <Text
            allowFontScaling={false}
            style={styles.label}
          >
            Full Name
          </Text>


          <TextInput
            allowFontScaling={false}
            placeholder="Enter your name"
            placeholderTextColor="#999"
            style={styles.input}
            value={name}
            onChangeText={setName}
          />


          <Text
            allowFontScaling={false}
            style={styles.label}
          >
            Mobile Number
          </Text>


          <TextInput
            allowFontScaling={false}
            placeholder="Enter mobile number"
            placeholderTextColor="#999"
            keyboardType="phone-pad"
            style={styles.input}
            value={mobile}
            onChangeText={setMobile}
            maxLength={10}
          />


          <Text
            allowFontScaling={false}
            style={styles.label}
          >
            Address
          </Text>


          <TextInput
            allowFontScaling={false}
            placeholder="House / Street / Area"
            placeholderTextColor="#999"
            style={[
              styles.input,
              styles.addressInput,
            ]}
            value={address}
            onChangeText={setAddress}
            multiline
          />


          <Text
            allowFontScaling={false}
            style={styles.label}
          >
            City
          </Text>


          <TextInput
            allowFontScaling={false}
            placeholder="Enter city"
            placeholderTextColor="#999"
            style={styles.input}
            value={city}
            onChangeText={setCity}
          />


          <Text
            allowFontScaling={false}
            style={styles.label}
          >
            PIN Code
          </Text>


          <TextInput
            allowFontScaling={false}
            placeholder="6-digit PIN code"
            placeholderTextColor="#999"
            keyboardType="number-pad"
            style={styles.input}
            value={pincode}
            onChangeText={setPincode}
            maxLength={6}
          />

        </View>


        {/* BANK OFFER */}

        <View style={styles.bankOfferBanner}>

          <Text style={styles.bankOfferIcon}>💳</Text>

          <Text style={styles.bankOfferText}>
            Get 10% instant discount up to ₹150 on YOMICO Bank Card EMI transactions. T&C apply.
          </Text>

        </View>


        {/* PAYMENT */}

        <View
          style={styles.paymentCard}
        >

          <Text
            style={styles.sectionTitle}
          >
            Payment Method
          </Text>


          <TouchableOpacity
            activeOpacity={0.8}
            style={[
              styles.paymentOptionRow,
              paymentMethod === PAY_ON_DELIVERY_METHOD &&
                styles.paymentOptionRowSelected,
            ]}
            onPress={() => setPaymentMethod(PAY_ON_DELIVERY_METHOD)}
          >

            <View
              style={[
                styles.radioOuter,
                paymentMethod === PAY_ON_DELIVERY_METHOD &&
                  styles.radioOuterSelected,
              ]}
            >
              {paymentMethod === PAY_ON_DELIVERY_METHOD && (
                <View style={styles.radioInner} />
              )}
            </View>


            <View
              style={styles.codTextContainer}
            >

              <Text
                style={styles.codTitle}
              >
                Pay on Delivery (UPI Only)
              </Text>


              <Text
                style={styles.codSubtitle}
              >
                Pay securely via UPI when your order is delivered. Cash is not accepted.
              </Text>

            </View>

          </TouchableOpacity>


          <TouchableOpacity
            activeOpacity={0.8}
            style={[
              styles.paymentOptionRow,
              styles.paymentOptionRowSpacing,
              paymentMethod === ONLINE_METHOD &&
                styles.paymentOptionRowSelected,
            ]}
            onPress={() => setPaymentMethod(ONLINE_METHOD)}
          >

            <View
              style={[
                styles.radioOuter,
                paymentMethod === ONLINE_METHOD &&
                  styles.radioOuterSelected,
              ]}
            >
              {paymentMethod === ONLINE_METHOD && (
                <View style={styles.radioInner} />
              )}
            </View>


            <View
              style={styles.codTextContainer}
            >

              <Text
                style={styles.codTitle}
              >
                Pay Online
              </Text>


              <Text
                style={styles.codSubtitle}
              >
                UPI, Cards &amp; Netbanking via Razorpay
              </Text>

            </View>

          </TouchableOpacity>

        </View>


       {/* COUPON */}

<View style={styles.paymentCard}>

  <Text style={styles.sectionTitle}>
    Coupon
  </Text>

  {appliedCoupon ? (

    <View style={styles.couponAppliedRow}>

      <View style={{ flex: 1 }}>

        <Text style={styles.couponAppliedCode}>
          {appliedCoupon.code} applied
        </Text>

        <Text style={styles.couponAppliedText}>
          You saved ₹{appliedCoupon.discountAmount.toFixed(0)}
        </Text>

      </View>

      <TouchableOpacity onPress={removeCoupon}>

        <Text style={styles.couponRemoveText}>
          Remove
        </Text>

      </TouchableOpacity>

    </View>

  ) : (

    <>

      <View style={styles.couponRow}>

        <TextInput
          allowFontScaling={false}
          placeholder="Enter coupon code"
          placeholderTextColor="#999"
          style={styles.couponInput}
          value={couponCode}
          onChangeText={setCouponCode}
          autoCapitalize="characters"
        />

        <TouchableOpacity
          style={styles.couponApplyButton}
          activeOpacity={0.8}
          disabled={applyingCoupon}
          onPress={applyCoupon}
        >

          <Text style={styles.couponApplyText}>
            {applyingCoupon ? "..." : "Apply"}
          </Text>

        </TouchableOpacity>

      </View>

      {!!couponError && (

        <Text style={styles.couponError}>
          {couponError}
        </Text>

      )}

    </>

  )}

</View>


       {/* BILL DETAILS */}

<View
  style={styles.summary}
>

  <Text
    style={styles.sectionTitle}
  >
    Bill details
  </Text>


  {/* ITEMS TOTAL */}

  <View
    style={styles.summaryRow}
  >

    <Text
      style={styles.summaryLabel}
    >
      Items total
    </Text>


    <View
      style={styles.billRight}
    >

      <Text
  style={styles.mrpBill}
>
  Saved ₹
  {Math.max(
    0,
    cartItemsTotalMRP - subtotal
  ).toFixed(0)}
</Text>


      <Text
        style={styles.mrpBill}
      >
        ₹{cartItemsTotalMRP.toFixed(0)}
      </Text>


      <Text
        style={styles.billPrice}
      >
        ₹{subtotal.toFixed(0)}
      </Text>

    </View>

  </View>


  {/* DELIVERY */}

  <View
    style={styles.summaryRow}
  >

    <Text
      style={styles.summaryLabel}
    >
      Delivery charge
    </Text>


    <View
      style={styles.billRight}
    >

      {shippingAmount === 0 && (

        <Text
          style={styles.mrpBill}
        >
          ₹{shippingSettings.standardShippingCharge}
        </Text>

      )}


      <Text
        style={
          shippingAmount === 0
            ? styles.freeText
            : styles.summaryValue
        }
      >
        {shippingAmount === 0
          ? "FREE"
          : `₹${shippingAmount}`}
      </Text>

    </View>

  </View>


  {/* ESTIMATED DELIVERY */}

  <View
    style={styles.summaryRow}
  >

    <Text
      style={styles.summaryLabel}
    >
      Estimated delivery
    </Text>

    <Text
      style={styles.summaryValue}
    >
      {getEstimatedDeliveryDate()}
    </Text>

  </View>


  {/* GST */}

  <View
    style={styles.summaryRow}
  >

    <Text
      style={styles.summaryLabel}
    >
      GST
    </Text>


    <Text
      style={styles.summaryValue}
    >
      ₹{gstAmount.toFixed(0)}
    </Text>

  </View>


  {/* COUPON DISCOUNT */}

  {appliedCoupon && (

    <View
      style={styles.summaryRow}
    >

      <Text
        style={styles.summaryLabel}
      >
        Coupon discount ({appliedCoupon.code})
      </Text>

      <Text
        style={styles.discountValue}
      >
        -₹{appliedCoupon.discountAmount.toFixed(0)}
      </Text>

    </View>

  )}


  {/* DIVIDER */}

  <View
    style={styles.totalDivider}
  />


  {/* GRAND TOTAL */}

  <View
    style={styles.summaryRow}
  >

    <Text
      style={styles.grandTotalLabel}
    >
      Grand total
    </Text>


    <Text
      style={styles.grandTotalValue}
    >
      ₹
      {/* Whole rupees, minimum ₹1 — the server's payable-total rule. */}
      {payableTotal(
        subtotal +
        shippingAmount +
        gstAmount -
        (appliedCoupon?.discountAmount || 0)
      )}
    </Text>

  </View>


  {/* SAVINGS */}

  <View
    style={styles.savingsBox}
  >

    <Text
      style={styles.savingsTitle}
    >
      Your total savings
    </Text>


    <Text
      style={styles.savingsAmount}
    >
      ₹
      {(
        Math.max(
          0,
          cartItemsTotalMRP - subtotal
        ) +
        (shippingAmount === 0
          ? shippingSettings.standardShippingCharge
          : 0)
      ).toFixed(0)}
    </Text>


    <Text
      style={styles.savingsText}
    >
      Includes product savings
      {shippingAmount === 0
        ? " and free delivery"
        : ""}
    </Text>

  </View>


  {/* SECURITY */}

  <View
    style={styles.securityRow}
  >

    <Text
      style={styles.securityText}
    >
      🔒 Secure order
    </Text>

  </View>

</View>


        {/* PLACE ORDER */}

        <TouchableOpacity
          style={[
            styles.placeButton,
            loading &&
              styles.disabledButton,
          ]}
          onPress={placeOrder}
          disabled={loading}
        >

          <Text
            style={styles.placeButtonText}
          >
            {loading
              ? "Placing Order..."
              : `Place Order • ${formatPaymentMethod(paymentMethod)}`}
          </Text>

        </TouchableOpacity>


        <View
          style={styles.bottomSpace}
        />

      </ScrollView>

    </SafeAreaView>

  );
}


const styles =
  StyleSheet.create({

    container: {
      flex: 1,
      backgroundColor: "#F5F5F5",
    },


    header: {
      backgroundColor: "#FFFFFF",
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: "#EEEEEE",
    },


    title: {
      fontSize: 20,
      fontWeight: "800",
      color: "#222222",
    },


    subtitle: {
      fontSize: 13,
      fontWeight: "600",
      color: "#777777",
      marginTop: 2,
    },


    savedAddressBanner: {
      backgroundColor: "#F3FFF6",
      marginTop: 7,
      marginHorizontal: 0,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderBottomWidth: 1,
      borderBottomColor: "#D7F0DD",
    },


    savedAddressTitle: {
      fontSize: 12,
      fontWeight: "800",
      color: "#16A34A",
    },


    savedAddressText: {
      fontSize: 10,
      color: "#666666",
      marginTop: 2,
    },


    savedAddressRow: {
      flexDirection: "row",
      alignItems: "center",
    },


    changeAddressText: {
      fontSize: 12,
      fontWeight: "700",
      color: "#16A34A",
      marginLeft: 10,
    },


    addressPickerList: {
      marginTop: 10,
    },


    addressPickerCard: {
      borderWidth: 1,
      borderColor: "#E2E8E4",
      borderRadius: 8,
      padding: 9,
      marginBottom: 7,
      backgroundColor: "#FFFFFF",
    },


    addressPickerCardActive: {
      borderColor: "#16A34A",
      backgroundColor: "#F3FFF6",
    },


    addressPickerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },


    addressPickerName: {
      fontSize: 12,
      fontWeight: "700",
      color: "#222222",
    },


    addressPickerDefault: {
      fontSize: 9,
      fontWeight: "700",
      color: "#16A34A",
      backgroundColor: "#E9FFF1",
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },


    addressPickerText: {
      fontSize: 11,
      color: "#777777",
      marginTop: 3,
    },


    bankOfferBanner: {
      flexDirection: "row",
      alignItems: "flex-start",
      backgroundColor: "#F1F7FF",
      marginHorizontal: 0,
      marginTop: 7,
      padding: 12,
    },


    bankOfferIcon: {
      fontSize: 16,
      marginRight: 8,
    },


    bankOfferText: {
      flex: 1,
      fontSize: 11,
      color: "#333333",
      lineHeight: 16,
    },


    couponRow: {
      flexDirection: "row",
      alignItems: "center",
    },


    couponInput: {
      flex: 1,
      height: 42,
      borderWidth: 1,
      borderColor: "#DDDDDD",
      borderRadius: 8,
      paddingHorizontal: 11,
      fontSize: 13,
      color: "#222222",
      marginRight: 8,
    },


    couponApplyButton: {
      height: 42,
      paddingHorizontal: 16,
      borderRadius: 8,
      backgroundColor: "#16A34A",
      alignItems: "center",
      justifyContent: "center",
    },


    couponApplyText: {
      color: "#FFFFFF",
      fontSize: 13,
      fontWeight: "700",
    },


    couponError: {
      marginTop: 6,
      fontSize: 11,
      color: "#DC2626",
    },


    couponAppliedRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#F3FFF6",
      borderWidth: 1,
      borderColor: "#16A34A",
      borderRadius: 8,
      padding: 10,
    },


    couponAppliedCode: {
      fontSize: 13,
      fontWeight: "700",
      color: "#16A34A",
    },


    couponAppliedText: {
      fontSize: 11,
      color: "#555555",
      marginTop: 2,
    },


    couponRemoveText: {
      fontSize: 12,
      fontWeight: "700",
      color: "#DC2626",
    },


    discountValue: {
      fontSize: 12,
      fontWeight: "700",
      color: "#16A34A",
    },


    form: {
      backgroundColor: "#FFFFFF",
      marginTop: 7,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },


    label: {
      fontSize: 13,
      fontWeight: "700",
      color: "#333333",
      marginBottom: 5,
    },


    input: {
      height: 44,
      borderWidth: 1,
      borderColor: "#DDDDDD",
      borderRadius: 8,
      paddingHorizontal: 11,
      fontSize: 13,
      color: "#222222",
      marginBottom: 11,
      backgroundColor: "#FFFFFF",
    },


    addressInput: {
      height: 65,
      paddingTop: 10,
      textAlignVertical: "top",
    },


    paymentCard: {
      backgroundColor: "#FFFFFF",
      marginTop: 7,
      padding: 14,
    },


    sectionTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: "#222222",
      marginBottom: 9,
    },


    paymentOptionRow: {
      flexDirection: "row",
      alignItems: "center",
      borderWidth: 1,
      borderColor: "#DDDDDD",
      borderRadius: 9,
      padding: 10,
      backgroundColor: "#FFFFFF",
    },


    paymentOptionRowSelected: {
      borderColor: "#16A34A",
      backgroundColor: "#F3FFF6",
    },


    paymentOptionRowSpacing: {
      marginTop: 10,
    },


    radioOuter: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: "#CCCCCC",
      backgroundColor: "#FFFFFF",
      alignItems: "center",
      justifyContent: "center",
    },


    radioOuterSelected: {
      borderColor: "#16A34A",
    },


    radioInner: {
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: "#16A34A",
    },


    codTextContainer: {
      marginLeft: 9,
    },


    codTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: "#222222",
    },


    codSubtitle: {
      fontSize: 11,
      color: "#777777",
      marginTop: 2,
    },


    summary: {
      backgroundColor: "#FFFFFF",
      marginTop: 7,
      padding: 14,
    },


    summaryRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 7,
    },


    summaryLabel: {
      fontSize: 13,
      color: "#555555",
    },


    summaryValue: {
      fontSize: 12,
      color: "#555555",
      textAlign: "right",
    },


    securityRow: {
      marginTop: 5,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: "#EEEEEE",
    },


    securityText: {
      fontSize: 11,
      color: "#16A34A",
      fontWeight: "600",
    },


    placeButton: {
      marginHorizontal: 14,
      marginTop: 11,
      backgroundColor: "#16A34A",
      height: 46,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
    },


    disabledButton: {
      opacity: 0.6,
    },


    placeButtonText: {
      color: "#FFFFFF",
      fontSize: 15,
      fontWeight: "800",
    },
billRight: {
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "flex-end",
  flex: 1,
},

mrpBill: {
  fontSize: 12,
  color: "#777777",
  textDecorationLine: "line-through",
  marginRight: 6,
},

billPrice: {
  fontSize: 13,
  fontWeight: "700",
  color: "#222222",
},

freeText: {
  fontSize: 13,
  fontWeight: "700",
  color: "#16A34A",
},

totalDivider: {
  borderTopWidth: 1,
  borderTopColor: "#EEEEEE",
  marginTop: 4,
  marginBottom: 9,
},

grandTotalLabel: {
  fontSize: 16,
  fontWeight: "800",
  color: "#222222",
},

grandTotalValue: {
  fontSize: 17,
  fontWeight: "800",
  color: "#16A34A",
},

savingsBox: {
  marginTop: 10,
  paddingTop: 10,
  paddingBottom: 8,
  borderTopWidth: 1,
  borderTopColor: "#EEEEEE",
  backgroundColor: "#F1F7FF",
  paddingHorizontal: 10,
  borderRadius: 8,
},

savingsTitle: {
  fontSize: 14,
  fontWeight: "800",
  color: "#4A90E2",
},

savingsAmount: {
  position: "absolute",
  right: 10,
  top: 10,
  fontSize: 15,
  fontWeight: "800",
  color: "#4A90E2",
},

savingsText: {
  fontSize: 10,
  color: "#555555",
  marginTop: 3,
  paddingRight: 70,
},

    bottomSpace: {
      height: 20,
    },

  });