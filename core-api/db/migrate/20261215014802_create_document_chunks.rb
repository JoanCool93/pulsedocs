class CreateDocumentChunks < ActiveRecord::Migration[8.1]
  def change
    create_table :document_chunks do |t|
      t.references :document, null: false, foreign_key: true
      t.integer :chunk_index, null: false
      t.text :content, null: false
      t.column :embedding, "vector(1536)"

      t.timestamps
    end

    add_index :document_chunks, :embedding, using: :hnsw, opclass: :vector_cosine_ops
  end
end
