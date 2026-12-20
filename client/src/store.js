import { configureStore, createSlice } from "@reduxjs/toolkit";
const shop = createSlice({
  name: "shop",
  initialState: { data: null, cart: [], wish: [] },
  reducers: {
    loaded(state, { payload }) {
      state.data = payload;
    },
    cartChanged(state, { payload }) {
      state.cart = payload;
    },
    wishlistChanged(state, { payload }) {
      state.wish = payload;
    },
  },
});
export const { loaded, cartChanged, wishlistChanged } = shop.actions;
export const store = configureStore({ reducer: shop.reducer });
