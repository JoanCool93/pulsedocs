class CreateDocuments < ActiveRecord::Migration[8.1]
  def change
    create_table :documents do |t|
      t.references :organization, null: false, foreign_key: true
      t.string :title
      t.text :content
      t.string :status

      t.timestamps
    end
  end
end
