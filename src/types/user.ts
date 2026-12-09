export interface User {
  id: string;
  username: string;
  avatar: string;
  online: boolean;
  bio?: string;
  featuredGift?: string | null;
  cardDecoration?: string | null;
}
