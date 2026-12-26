
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_jobs": {
                  Row: {
                    "attempt": number,"created_at": string,"error_code": string | null,"finished_at": string | null,"id": string,"input": NonNullable<Json>,"is_mock": boolean,"lock_token": string | null,"locked_until": string | null,"next_run_at": string,"product_id": string,"provider": string | null,"provider_job_id": string | null,"result": Json | null,"resumes": number,"started_at": string | null,"status": string,"step": string,"tries": number
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt"?: number,"created_at"?: string,"error_code"?: string | null,"finished_at"?: string | null,"id"?: string,"input"?: NonNullable<Json>,"is_mock"?: boolean,"lock_token"?: string | null,"locked_until"?: string | null,"next_run_at"?: string,"product_id": string,"provider"?: string | null,"provider_job_id"?: string | null,"result"?: Json | null,"resumes"?: number,"started_at"?: string | null,"status"?: string,"step": string,"tries"?: number
                  }
                  Update: {
                    "attempt"?: number,"created_at"?: string,"error_code"?: string | null,"finished_at"?: string | null,"id"?: string,"input"?: NonNullable<Json>,"is_mock"?: boolean,"lock_token"?: string | null,"locked_until"?: string | null,"next_run_at"?: string,"product_id"?: string,"provider"?: string | null,"provider_job_id"?: string | null,"result"?: Json | null,"resumes"?: number,"started_at"?: string | null,"status"?: string,"step"?: string,"tries"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_jobs_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_usage": {
                  Row: {
                    "day": string,"scope": string,"step": string,"used": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"scope": string,"step": string,"used"?: number
                  }
                  Update: {
                    "day"?: string,"scope"?: string,"step"?: string,"used"?: number
                  }
                  Relationships: [
                    
                  ]
                },"orders": {
                  Row: {
                    "checkout_url": string | null,"created_at": string,"currency": string,"expires_at": string,"id": string,"name": string,"paid_at": string | null,"price": number,"product_id": string | null,"provider": string,"provider_payment_id": string | null,"refund_due": boolean,"sale_id": string | null,"size": string,"status": string,"store_id": string,"variant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checkout_url"?: string | null,"created_at"?: string,"currency": string,"expires_at": string,"id": string,"name": string,"paid_at"?: string | null,"price": number,"product_id"?: string | null,"provider": string,"provider_payment_id"?: string | null,"refund_due"?: boolean,"sale_id"?: string | null,"size": string,"status"?: string,"store_id": string,"variant_id"?: string | null
                  }
                  Update: {
                    "checkout_url"?: string | null,"created_at"?: string,"currency"?: string,"expires_at"?: string,"id"?: string,"name"?: string,"paid_at"?: string | null,"price"?: number,"product_id"?: string | null,"provider"?: string,"provider_payment_id"?: string | null,"refund_due"?: boolean,"sale_id"?: string | null,"size"?: string,"status"?: string,"store_id"?: string,"variant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"product_images": {
                  Row: {
                    "created_at": string,"height": number,"id": string,"is_mock": boolean,"job_id": string | null,"kind": string,"mime_type": string,"model_id": string | null,"product_id": string,"storage_path": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"height": number,"id"?: string,"is_mock"?: boolean,"job_id"?: string | null,"kind": string,"mime_type": string,"model_id"?: string | null,"product_id": string,"storage_path": string,"width": number
                  }
                  Update: {
                    "created_at"?: string,"height"?: number,"id"?: string,"is_mock"?: boolean,"job_id"?: string | null,"kind"?: string,"mime_type"?: string,"model_id"?: string | null,"product_id"?: string,"storage_path"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_images_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "ai_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_images_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_variants": {
                  Row: {
                    "id": string,"product_id": string,"quantity": number,"size": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"product_id": string,"quantity"?: number,"size": string
                  }
                  Update: {
                    "id"?: string,"product_id"?: string,"quantity"?: number,"size"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_variants_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "category": string | null,"color": string | null,"created_at": string,"id": string,"name": string | null,"price": number | null,"show_cutout": boolean,"show_on_model": boolean,"status": string,"store_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"color"?: string | null,"created_at"?: string,"id": string,"name"?: string | null,"price"?: number | null,"show_cutout"?: boolean,"show_on_model"?: boolean,"status"?: string,"store_id": string,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string | null,"color"?: string | null,"created_at"?: string,"id"?: string,"name"?: string | null,"price"?: number | null,"show_cutout"?: boolean,"show_on_model"?: boolean,"status"?: string,"store_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"sales": {
                  Row: {
                    "channel": string,"id": string,"name": string,"price": number,"product_id": string | null,"size": string,"sold_at": string,"store_id": string,"variant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "channel"?: string,"id": string,"name": string,"price": number,"product_id"?: string | null,"size": string,"sold_at"?: string,"store_id": string,"variant_id"?: string | null
                  }
                  Update: {
                    "channel"?: string,"id"?: string,"name"?: string,"price"?: number,"product_id"?: string | null,"size"?: string,"sold_at"?: string,"store_id"?: string,"variant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"stores": {
                  Row: {
                    "created_at": string,"currency": string,"id": string,"name": string,"owner_id": string,"slug": string,"whatsapp": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"currency"?: string,"id"?: string,"name": string,"owner_id": string,"slug": string,"whatsapp": string
                  }
                  Update: {
                    "created_at"?: string,"currency"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"slug"?: string,"whatsapp"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "adjust_stock":
{ Args: { "p_delta": number,"p_variant_id": string }; Returns: number
                           },
"ai_quota_left":
{ Args: { "p_limits": Json,"p_step": string,"p_store_id": string }; Returns: number
                           },
"claim_ai_job":
{ Args: { "p_job_id": string,"p_lease_seconds"?: number }; Returns: {
              "attempt": number,
"created_at": string,
"error_code": string | null,
"finished_at": string | null,
"id": string,
"input": NonNullable<Json>,
"is_mock": boolean,
"lock_token": string | null,
"locked_until": string | null,
"next_run_at": string,
"product_id": string,
"provider": string | null,
"provider_job_id": string | null,
"result": Json | null,
"resumes": number,
"started_at": string | null,
"status": string,
"step": string,
"tries": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ai_jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"complete_ai_job":
{ Args: { "p_image": Json,"p_is_mock": boolean,"p_job_id": string,"p_lock_token": string,"p_provider": string,"p_result": Json }; Returns: boolean
                           },
"confirm_order":
{ Args: { "p_order_id": string,"p_payment_id": string,"p_provider": string }; Returns: string
                           },
"consume_ai_quota":
{ Args: { "p_limits": Json,"p_step": string,"p_store_id": string }; Returns: boolean
                           },
"create_order":
{ Args: { "p_order_id": string,"p_product_id": string,"p_provider": string,"p_size": string,"p_slug": string }; Returns: Json
                           },
"create_product_draft":
{ Args: { "p_height": number,"p_limits": Json,"p_mime_type": string,"p_model_id": string,"p_product_id": string,"p_storage_path": string,"p_store_id": string,"p_width": number }; Returns: boolean
                           },
"get_dashboard":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_public_catalog":
{ Args: { "p_slug": string }; Returns: Json
                           },
"get_public_image":
{ Args: { "p_image_id": string }; Returns: {
              "kind": string,"mime_type": string,"storage_path": string
            }[]
                           },
"list_sales":
{ Args: { "p_period": string }; Returns: Json
                           },
"mark_order_refunded":
{ Args: { "p_order_id": string,"p_payment_id": string }; Returns: undefined
                           },
"reject_order":
{ Args: { "p_order_id": string,"p_provider": string }; Returns: undefined
                           },
"request_model_view":
{ Args: { "p_draft_only"?: boolean,"p_limits": Json,"p_model_id": string,"p_product_id": string }; Returns: string
                           },
"reserved_units":
{ Args: { "p_except"?: string,"p_variant_id": string }; Returns: number
                           },
"retry_ai_job":
{ Args: { "p_job_id": string,"p_limits": Json }; Returns: string
                           },
"save_product":
{ Args: { "p_category": string,"p_color": string,"p_name": string,"p_price": number,"p_product_id": string,"p_publish": boolean,"p_show_cutout": boolean,"p_show_on_model": boolean,"p_variants": Json }; Returns: undefined
                           },
"sell_unit":
{ Args: { "p_sale_id": string,"p_variant_id": string }; Returns: number
                           },
"set_product_status":
{ Args: { "p_product_id": string,"p_status": string }; Returns: undefined
                           },
"undo_sale":
{ Args: { "p_sale_id": string }; Returns: number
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
