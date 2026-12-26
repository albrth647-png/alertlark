import { registerAdapter } from '../adapters';
import { googleAdapter } from './google';
import { shopifyAdapter } from './shopify';
import { woocommerceAdapter } from './woocommerce';
import { notionAdapter } from './notion';
import { stripeAdapter } from './stripe';
import { hubspotAdapter } from './hubspot';
import { atlassianAdapter } from './atlassian';
import { customApiAdapter } from './custom_api';
import { customOauthAdapter } from './custom_oauth';
import { microsoft365Adapter } from './microsoft365';

registerAdapter(googleAdapter);
registerAdapter(shopifyAdapter);
registerAdapter(woocommerceAdapter);
registerAdapter(notionAdapter);
registerAdapter(stripeAdapter);
registerAdapter(hubspotAdapter);
registerAdapter(atlassianAdapter);
registerAdapter(customApiAdapter);
registerAdapter(customOauthAdapter);
registerAdapter(microsoft365Adapter);

export {
  googleAdapter,
  shopifyAdapter,
  woocommerceAdapter,
  notionAdapter,
  stripeAdapter,
  hubspotAdapter,
  atlassianAdapter,
  customApiAdapter,
  customOauthAdapter,
  microsoft365Adapter,
};
