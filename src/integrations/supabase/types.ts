export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      airtime_prices: {
        Row: {
          country: string
          created_at: string
          currency: string
          face_value: number
          id: string
          network: string
          price: number
          user_id: string
          utility_type: string
        }
        ComputedFields: never
        Insert: {
          country: string
          created_at?: string
          currency: string
          face_value: number
          id?: string
          network: string
          price: number
          user_id?: string
          utility_type?: string
        }
        Update: {
          country?: string
          created_at?: string
          currency?: string
          face_value?: number
          id?: string
          network?: string
          price?: number
          user_id?: string
          utility_type?: string
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          created_at: string
          publishable_key: string
          rotated_at: string
          secret_hash: string
          secret_hint: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          publishable_key: string
          rotated_at?: string
          secret_hash: string
          secret_hint: string
          user_id?: string
        }
        Update: {
          created_at?: string
          publishable_key?: string
          rotated_at?: string
          secret_hash?: string
          secret_hint?: string
          user_id?: string
        }
        Relationships: []
      }
      bills: {
        Row: {
          account_ref: string | null
          amount: number | null
          category: string
          country: string
          created_at: string
          currency: string
          description: string | null
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_ref?: string | null
          amount?: number | null
          category: string
          country: string
          created_at?: string
          currency: string
          description?: string | null
          id?: string
          name: string
          user_id?: string
        }
        Update: {
          account_ref?: string | null
          amount?: number | null
          category?: string
          country?: string
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      card_transfers: {
        Row: {
          amount: number
          card_id: string
          created_at: string
          currency: string
          direction: string
          id: string
          reference: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          card_id: string
          created_at?: string
          currency: string
          direction: string
          id?: string
          reference?: string
          user_id?: string
        }
        Update: {
          amount?: number
          card_id?: string
          created_at?: string
          currency?: string
          direction?: string
          id?: string
          reference?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_transfers_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "virtual_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      content_items: {
        Row: {
          created_at: string
          id: string
          kind: string
          mime: string | null
          name: string
          parent_id: string | null
          size: number | null
          storage_path: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          mime?: string | null
          name: string
          parent_id?: string | null
          size?: number | null
          storage_path?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          mime?: string | null
          name?: string
          parent_id?: string | null
          size?: number | null
          storage_path?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_items_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_links: {
        Row: {
          active: boolean
          amount: number
          content_id: string | null
          created_at: string
          currency: string
          description: string | null
          id: string
          methods: string[]
          slug: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount: number
          content_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          methods?: string[]
          slug?: string
          title: string
          user_id?: string
        }
        Update: {
          active?: boolean
          amount?: number
          content_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          methods?: string[]
          slug?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_links_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          business_name: string | null
          country: string | null
          created_at: string
          full_name: string | null
          id: string
          logo_url: string | null
          phone: string | null
          support_email: string | null
          verification_status: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          business_name?: string | null
          country?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          logo_url?: string | null
          phone?: string | null
          support_email?: string | null
          verification_status?: string
          website?: string | null
        }
        Update: {
          business_name?: string | null
          country?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          logo_url?: string | null
          phone?: string | null
          support_email?: string | null
          verification_status?: string
          website?: string | null
        }
        Relationships: []
      }
      team_members: {
        Row: {
          access: string[]
          created_at: string
          email: string
          full_name: string
          id: string
          owner_id: string
          role: string
          status: string
        }
        ComputedFields: never
        Insert: {
          access?: string[]
          created_at?: string
          email: string
          full_name: string
          id?: string
          owner_id?: string
          role: string
          status?: string
        }
        Update: {
          access?: string[]
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          owner_id?: string
          role?: string
          status?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          card_id: string | null
          counterparty: string | null
          created_at: string
          currency: string
          id: string
          kind: string
          method: string
          reference: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          card_id?: string | null
          counterparty?: string | null
          created_at?: string
          currency?: string
          id?: string
          kind: string
          method: string
          reference?: string
          status?: string
          user_id?: string
        }
        Update: {
          amount?: number
          card_id?: string | null
          counterparty?: string | null
          created_at?: string
          currency?: string
          id?: string
          kind?: string
          method?: string
          reference?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "virtual_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      virtual_cards: {
        Row: {
          bg_image: string | null
          billing_address: string | null
          billing_city: string | null
          billing_country: string | null
          color: string | null
          created_at: string
          currency: string
          email: string | null
          expiry: string
          frozen: boolean
          holder_name: string | null
          id: string
          label: string
          last4: string
          logo_url: string | null
          number: string
          phone: string | null
          postal_code: string | null
          spend_limit: number
          template: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bg_image?: string | null
          billing_address?: string | null
          billing_city?: string | null
          billing_country?: string | null
          color?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          expiry?: string
          frozen?: boolean
          holder_name?: string | null
          id?: string
          label: string
          last4?: string
          logo_url?: string | null
          number?: string
          phone?: string | null
          postal_code?: string | null
          spend_limit?: number
          template?: string
          user_id?: string
        }
        Update: {
          bg_image?: string | null
          billing_address?: string | null
          billing_city?: string | null
          billing_country?: string | null
          color?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          expiry?: string
          frozen?: boolean
          holder_name?: string | null
          id?: string
          label?: string
          last4?: string
          logo_url?: string | null
          number?: string
          phone?: string | null
          postal_code?: string | null
          spend_limit?: number
          template?: string
          user_id?: string
        }
        Relationships: []
      }
      wallets: {
        Row: {
          created_at: string
          currency: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          id?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      webhook_endpoints: {
        Row: {
          active: boolean
          created_at: string
          events: string[]
          id: string
          secret: string
          url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          events?: string[]
          id?: string
          secret?: string
          url: string
          user_id?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          events?: string[]
          id?: string
          secret?: string
          url?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_verified: { Args: { uid: string }; Returns: boolean }
      issue_api_key: { Args: { p_rotate?: boolean }; Returns: string }
      submit_verification: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      transfer_card_funds: {
        Args: { p_amount: number; p_card_id: string; p_direction: string }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
